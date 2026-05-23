"""
db/database.py — SQLite Persistence Layer
==========================================
Manages all data storage for the SRE monitor.

Schema design decisions:
  - `services` holds config — what to monitor and at what SLA threshold.
  - `check_logs` holds immutable time-series data — every check result ever made.
    This is append-only by design. We never update or delete log rows because
    historical accuracy matters for uptime calculations. Deleting a failure row
    would artificially inflate your uptime percentage.
  - Indexes on (service_id, timestamp) make time-windowed metric queries fast
    even as check_logs grows to hundreds of thousands of rows.
"""

import os
import sqlite3
from datetime import datetime, timezone

# Read from environment; fall back to a local path for development
DB_PATH = os.getenv("DATABASE_PATH", "db/sre_monitor.db")


def get_connection() -> sqlite3.Connection:
    """
    Return a SQLite connection with row_factory so rows behave like dicts.
    We set check_same_thread=False because FastAPI's async workers may call
    this from different threads — SQLite handles concurrent reads fine,
    and we serialize all writes through a single background worker.
    """
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    # WAL mode dramatically improves concurrent read performance
    conn.execute("PRAGMA journal_mode=WAL")
    return conn


def init_db():
    """
    Create tables and indexes on first run. Safe to call multiple times
    because of IF NOT EXISTS guards.
    """
    os.makedirs(os.path.dirname(DB_PATH) if os.path.dirname(DB_PATH) else ".", exist_ok=True)

    with get_connection() as conn:
        # ── Services table ────────────────────────────────────────────────────
        # Stores the *configuration* for each monitored endpoint.
        # sla_threshold_ms: if a response exceeds this, we classify as DEGRADED.
        conn.execute("""
            CREATE TABLE IF NOT EXISTS services (
                id               INTEGER PRIMARY KEY AUTOINCREMENT,
                name             TEXT    NOT NULL UNIQUE,
                url              TEXT    NOT NULL,
                sla_threshold_ms INTEGER NOT NULL DEFAULT 1000,
                created_at       TEXT    NOT NULL,
                enabled          INTEGER NOT NULL DEFAULT 1
            )
        """)

        # ── Check logs table ──────────────────────────────────────────────────
        # Append-only time-series of every health check performed.
        # success=1 means HTTP 2xx AND within timeout — not just "got a response".
        # A 500 response is recorded as success=0 even though we got bytes back.
        conn.execute("""
            CREATE TABLE IF NOT EXISTS check_logs (
                id              INTEGER PRIMARY KEY AUTOINCREMENT,
                service_id      INTEGER NOT NULL,
                timestamp       TEXT    NOT NULL,
                status_code     INTEGER,            -- NULL if connection failed
                response_time_ms REAL   NOT NULL,
                success         INTEGER NOT NULL,   -- 1=healthy/degraded, 0=down
                classification  TEXT    NOT NULL,   -- HEALTHY | DEGRADED | DOWN
                error_message   TEXT,               -- populated on failure/timeout
                FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE
            )
        """)

        # Index to make "get last N checks for service X" fast
        conn.execute("""
            CREATE INDEX IF NOT EXISTS idx_logs_service_time
            ON check_logs (service_id, timestamp DESC)
        """)

        conn.commit()


# ── Service CRUD ──────────────────────────────────────────────────────────────

def create_service(name: str, url: str, sla_threshold_ms: int) -> dict:
    with get_connection() as conn:
        now = datetime.now(timezone.utc).isoformat()
        cursor = conn.execute(
            "INSERT INTO services (name, url, sla_threshold_ms, created_at) VALUES (?,?,?,?)",
            (name, url, sla_threshold_ms, now)
        )
        conn.commit()
        return get_service_by_id(cursor.lastrowid)


def get_service_by_id(service_id: int) -> dict | None:
    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM services WHERE id = ?", (service_id,)
        ).fetchone()
    return dict(row) if row else None


def get_all_services() -> list[dict]:
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT * FROM services WHERE enabled = 1 ORDER BY created_at"
        ).fetchall()
    return [dict(r) for r in rows]


def delete_service(service_id: int) -> bool:
    """Soft-delete by disabling. Hard delete would lose historical log data."""
    with get_connection() as conn:
        cursor = conn.execute(
            "UPDATE services SET enabled = 0 WHERE id = ?", (service_id,)
        )
        conn.commit()
    return cursor.rowcount > 0


# ── Check log writes ──────────────────────────────────────────────────────────

def insert_check_log(service_id: int, timestamp: str, status_code: int | None,
                     response_time_ms: float, success: bool,
                     classification: str, error_message: str | None = None):
    """Append a single check result to the immutable log."""
    with get_connection() as conn:
        conn.execute("""
            INSERT INTO check_logs
                (service_id, timestamp, status_code, response_time_ms,
                 success, classification, error_message)
            VALUES (?,?,?,?,?,?,?)
        """, (service_id, timestamp, status_code,
              response_time_ms, int(success), classification, error_message))
        conn.commit()


# ── Metric queries ────────────────────────────────────────────────────────────

def get_metrics(service_id: int, window_hours: int = 24) -> dict:
    """
    Compute SRE metrics over a rolling time window.

    Why a time window?
      Uptime calculated "all time" is misleading — an incident last month
      shouldn't permanently crater your 99.9% SLA target. Rolling windows
      (24h, 7d, 30d) are how real SLOs work.
    """
    with get_connection() as conn:
        # Use SQLite's datetime arithmetic for the window filter
        window_filter = f"datetime(timestamp) >= datetime('now', '-{window_hours} hours')"

        row = conn.execute(f"""
            SELECT
                COUNT(*)                                         AS total_checks,
                SUM(success)                                     AS successful_checks,
                AVG(response_time_ms)                            AS avg_response_time_ms,
                MIN(response_time_ms)                            AS min_response_time_ms,
                MAX(response_time_ms)                            AS max_response_time_ms,
                SUM(CASE WHEN success = 0 THEN 1 ELSE 0 END)    AS total_failures,
                MAX(CASE WHEN success = 1 THEN timestamp END)    AS last_success,
                MAX(CASE WHEN success = 0 THEN timestamp END)    AS last_failure,
                SUM(CASE WHEN classification = 'HEALTHY'  THEN 1 ELSE 0 END) AS healthy_count,
                SUM(CASE WHEN classification = 'DEGRADED' THEN 1 ELSE 0 END) AS degraded_count,
                SUM(CASE WHEN classification = 'DOWN'     THEN 1 ELSE 0 END) AS down_count
            FROM check_logs
            WHERE service_id = ? AND {window_filter}
        """, (service_id,)).fetchone()

    data = dict(row)
    total = data["total_checks"] or 0
    successes = data["successful_checks"] or 0

    # Uptime % = successful checks / total checks
    # "Successful" here means we got a valid HTTP response (any status code
    # that didn't timeout or error). A 500 is still "up" from a network
    # perspective — the server responded.
    uptime_pct = round((successes / total * 100), 4) if total > 0 else None

    # SLA compliance = checks classified HEALTHY / total checks
    # This is stricter than uptime — a slow response violates SLA even if up
    healthy = data["healthy_count"] or 0
    sla_compliance_pct = round((healthy / total * 100), 4) if total > 0 else None

    return {
        "window_hours":       window_hours,
        "total_checks":       total,
        "uptime_pct":         uptime_pct,
        "sla_compliance_pct": sla_compliance_pct,
        "avg_response_time_ms": round(data["avg_response_time_ms"] or 0, 2),
        "min_response_time_ms": round(data["min_response_time_ms"] or 0, 2),
        "max_response_time_ms": round(data["max_response_time_ms"] or 0, 2),
        "total_failures":     data["total_failures"] or 0,
        "healthy_checks":     healthy,
        "degraded_checks":    data["degraded_count"] or 0,
        "down_checks":        data["down_count"] or 0,
        "last_success":       data["last_success"],
        "last_failure":       data["last_failure"],
    }


def get_recent_logs(service_id: int, limit: int = 50) -> list[dict]:
    """Return the most recent check logs for a service, newest first."""
    with get_connection() as conn:
        rows = conn.execute("""
            SELECT * FROM check_logs
            WHERE service_id = ?
            ORDER BY timestamp DESC
            LIMIT ?
        """, (service_id, limit)).fetchall()
    return [dict(r) for r in rows]


def get_all_latest_status() -> list[dict]:
    """
    Return the single most recent check for every enabled service.
    Used by GET /status to give an instant system-wide health snapshot.
    The subquery pattern (MAX(id)) is more portable than DISTINCT ON.
    """
    with get_connection() as conn:
        rows = conn.execute("""
            SELECT s.id, s.name, s.url, s.sla_threshold_ms,
                   cl.timestamp, cl.status_code, cl.response_time_ms,
                   cl.classification, cl.error_message
            FROM services s
            LEFT JOIN check_logs cl
                ON cl.id = (
                    SELECT id FROM check_logs
                    WHERE service_id = s.id
                    ORDER BY timestamp DESC
                    LIMIT 1
                )
            WHERE s.enabled = 1
            ORDER BY s.name
        """).fetchall()
    return [dict(r) for r in rows]
