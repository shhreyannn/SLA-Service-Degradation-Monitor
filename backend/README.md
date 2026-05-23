# SRE Monitor — Service Reliability Platform

A production-style Service Reliability Monitor built for engineering portfolios.
Continuously probes HTTP endpoints, classifies their health, tracks uptime and
latency over time, and evaluates SLA compliance — all from a single Docker container.

---

## Table of Contents

1. [System Overview](#1-system-overview)
2. [Architecture Diagram](#2-architecture-diagram)
3. [Project Structure](#3-project-structure)
4. [Quick Start — Local](#4-quick-start--local)
5. [Quick Start — Docker](#5-quick-start--docker)
6. [API Reference](#6-api-reference)
7. [SLA Logic Explained](#7-sla-logic-explained)
8. [Configuration](#8-configuration)
9. [Design Trade-offs](#9-design-trade-offs)
10. [Limitations & Future Improvements](#10-limitations--future-improvements)
11. [Interview Cheat-sheet](#11-interview-cheat-sheet)

---

## 1. System Overview

Most monitoring tools are opaque black boxes. This one is intentionally transparent
— every decision is documented, every formula is visible, every module is explainable
in a five-minute interview conversation.

The system answers four operational questions for every monitored service:

| Question | Metric |
|---|---|
| Is the service reachable? | Uptime % |
| Is it responding fast enough? | SLA compliance % |
| Is it trending toward an outage? | DEGRADED classification |
| What happened historically? | Append-only check log |

**What makes this different from a basic "website checker":**
- Three-state health model (HEALTHY / DEGRADED / DOWN) catches degradation *before* outages
- Per-service SLA thresholds — not one global timeout for everything
- Rolling time window metrics (24h by default) matching real SLO practice
- Retry logic with exponential backoff (not every blip is an outage)
- Fully structured JSON logging — log lines can be ingested by any log aggregator
- Async concurrent checks — 50 services, each with a 10s timeout, still complete in ~10s

---

## 2. Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────────┐
│                         Docker Container                             │
│                                                                      │
│  ┌──────────────────────────────────┐  ┌────────────────────────┐   │
│  │         FastAPI (app.py)          │  │  Background Worker     │   │
│  │                                  │  │  (workers/monitor.py)  │   │
│  │  POST /services     Add service  │  │                        │   │
│  │  GET  /services     List all     │  │  Every N seconds:      │   │
│  │  DELETE /services/{id}  Remove   │  │  ┌─ for each service ─┐│   │
│  │  GET  /status       Snapshot     │  │  │  GET url           ││   │
│  │  GET  /metrics/{id} Detailed     │  │  │  measure latency   ││   │
│  │  GET  /dashboard    HTML UI      │  │  │  retry on failure  ││   │
│  │  GET  /health       Liveness     │  │  │  classify health   ││   │
│  └──────────────┬───────────────────┘  │  │  write to DB       ││   │
│                 │                      │  └────────────────────┘│   │
│                 │ reads/writes         └──────────┬─────────────┘   │
│                 │                                 │ writes          │
│          ┌──────▼─────────────────────────────────▼──────┐         │
│          │              SQLite (WAL mode)                 │         │
│          │                                                │         │
│          │  services   — configuration (name, url, SLA)  │         │
│          │  check_logs — append-only time-series results  │         │
│          └────────────────────────────────────────────────┘         │
│                                                                      │
│  stdout → structured JSON logs (one line per event)                  │
└─────────────────────────────────────────────────────────────────────┘

External services being monitored:
  https://api.example.com/health  ← probe
  https://payment-service/ping    ← probe
  https://auth.internal/status    ← probe
```

**Request flow for a check cycle:**
```
asyncio.sleep(N) →
  run_check_cycle() →
    [concurrent] check_service(svc_A), check_service(svc_B), check_service(svc_C) →
      aiohttp.get(url) → measure latency → retry if failed →
      classify(success, latency, sla_threshold) → HEALTHY / DEGRADED / DOWN →
      insert_check_log(DB) → emit JSON log line
```

---

## 3. Project Structure

```
sre-monitor/
├── Dockerfile
├── requirements.txt
├── README.md
└── backend/
    ├── app.py                       # FastAPI app — all routes + startup hook
    ├── db/
    │   ├── __init__.py
    │   └── database.py              # SQLite schema, CRUD, metric queries
    ├── utils/
    │   ├── __init__.py
    │   ├── classifier.py            # HEALTHY / DEGRADED / DOWN logic (pure functions)
    │   └── logger.py                # Structured JSON formatter
    ├── workers/
    │   ├── __init__.py
    │   └── monitor.py               # Async background check worker + retry logic
    └── templates/
        ├── dashboard.html           # Live system overview (Jinja2)
        └── metrics.html             # Per-service metrics detail page
```

---

## 4. Quick Start — Local

**Prerequisites:** Python 3.11+

```bash
# 1. Navigate to the project
cd sre-monitor

# 2. Create and activate a virtual environment
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate

# 3. Install dependencies
pip install -r requirements.txt

# 4. Start the server
cd backend
uvicorn app:app --host 0.0.0.0 --port 8000 --reload
```

**You should see:**
```json
{"timestamp": "...", "level": "INFO", "message": "SRE Monitor started", "event": "startup"}
{"timestamp": "...", "level": "INFO", "message": "Monitoring worker started", "event": "worker_start"}
```

**Open in your browser:**

| URL | What you see |
|---|---|
| `http://localhost:8000/dashboard` | Live monitoring dashboard |
| `http://localhost:8000/docs` | Interactive API explorer |
| `http://localhost:8000/status` | Raw JSON system status |

**Add your first service:**
```bash
curl -X POST http://localhost:8000/services \
  -H "Content-Type: application/json" \
  -d '{
    "name": "httpbin",
    "url": "https://httpbin.org/get",
    "sla_threshold_ms": 1000
  }'
```

Within 30 seconds the worker will check it and you'll see it on the dashboard.

---

## 5. Quick Start — Docker

```bash
# From the sre-monitor/ root directory
docker build -t sre-monitor .

# Run with default settings
docker run -d \
  --name sre-monitor \
  -p 8000:8000 \
  sre-monitor

# Persist the database across container restarts
docker run -d \
  --name sre-monitor \
  -p 8000:8000 \
  -v $(pwd)/data:/app/db \
  sre-monitor

# Custom configuration
docker run -d \
  --name sre-monitor \
  -p 8000:8000 \
  -e CHECK_INTERVAL_SECONDS=15 \
  -e DRIFT_THRESHOLD=500 \
  -e RETRY_COUNT=3 \
  sre-monitor

# Stream logs
docker logs -f sre-monitor

# Check health
docker inspect --format='{{.State.Health.Status}}' sre-monitor

# Stop and remove
docker stop sre-monitor && docker rm sre-monitor
```

---

## 6. API Reference

### POST `/services`

Register a new endpoint for monitoring.

**Request:**
```json
{
  "name": "payment-api",
  "url": "https://api.payments.example.com/health",
  "sla_threshold_ms": 800
}
```

**Response (201):**
```json
{
  "id": 1,
  "name": "payment-api",
  "url": "https://api.payments.example.com/health",
  "sla_threshold_ms": 800,
  "created_at": "2024-08-15T10:00:00+00:00",
  "enabled": 1
}
```

---

### GET `/services`

List all monitored services.

---

### DELETE `/services/{id}`

Stop monitoring a service. Historical data is preserved (soft delete).

---

### GET `/status`

System-wide health snapshot — one row per service, most recent check.

**Response:**
```json
{
  "overall_status": "DEGRADED",
  "summary": { "total": 3, "healthy": 2, "degraded": 1, "down": 0 },
  "services": [
    {
      "id": 1, "name": "payment-api",
      "classification": "DEGRADED",
      "response_time_ms": 1243.5,
      "status_code": 200,
      "timestamp": "2024-08-15T10:05:30+00:00"
    }
  ]
}
```

`overall_status` values: `OPERATIONAL` | `DEGRADED` | `INCIDENT` | `NO_SERVICES`

---

### GET `/metrics/{id}?window_hours=24`

Detailed metrics for one service over a rolling time window.

**Response:**
```json
{
  "service": { "id": 1, "name": "payment-api", "sla_threshold_ms": 800 },
  "metrics": {
    "window_hours": 24,
    "total_checks": 2880,
    "uptime_pct": 99.931,
    "sla_compliance_pct": 97.4,
    "avg_response_time_ms": 342.1,
    "min_response_time_ms": 180.2,
    "max_response_time_ms": 2100.8,
    "total_failures": 2,
    "healthy_checks": 2803,
    "degraded_checks": 75,
    "down_checks": 2,
    "last_success": "2024-08-15T10:05:30+00:00",
    "last_failure": "2024-08-15T02:14:11+00:00"
  }
}
```

---

### GET `/health`

Liveness probe. Returns 200 when the API is up.

---

### GET `/dashboard`

HTML monitoring dashboard. Open in a browser.

### GET `/metrics/{id}/view`

HTML metrics detail page for one service.

---

## 7. SLA Logic Explained

### The Three-State Model

```
                  ┌─────────────────────────────────┐
  Request sent ──►│ Did we get any HTTP response?   │
                  └─────────────────────────────────┘
                           │           │
                         YES           NO
                           │           │
                           ▼           ▼
              ┌────────────────────┐  DOWN
              │ Was response 2xx   │  (unreachable after retries)
              │ or 3xx?            │
              └────────────────────┘
                    │         │
                  YES         NO
                    │         │
                    ▼         ▼
       ┌────────────────────┐ DOWN
       │ response_time_ms   │ (4xx/5xx = service error)
       │ ≤ sla_threshold_ms?│
       └────────────────────┘
              │         │
            YES         NO
              │         │
              ▼         ▼
          HEALTHY    DEGRADED
```

### Why "DEGRADED" Matters

A binary up/down monitor misses the most common precursor to outages: latency
degradation. When a database starts struggling, services don't immediately go
down — they slow down first. DEGRADED catches this early-warning signal.

Real-world example: If your payment API normally responds in 200ms and starts
responding in 1500ms, users aren't getting errors yet — but something is wrong.
DEGRADED fires immediately. DOWN would only fire if it timed out completely.

### SLA Compliance vs Uptime

These are different metrics and both matter:

- **Uptime %** = successful HTTP responses / total checks
  Answers: "Was the service reachable?"

- **SLA Compliance %** = HEALTHY checks / total checks
  Answers: "Was the service meeting its latency contract?"

A service can be 100% "up" (every request got a response) but only 85% SLA
compliant (many responses were slow). Both metrics appear on the dashboard.

### Retry Logic

Before classifying a service as DOWN, the worker retries up to RETRY_COUNT times
(default 2) with exponential backoff:

```
Attempt 0: immediate
Attempt 1: wait 1s
Attempt 2: wait 2s
```

This prevents transient network blips from triggering false DOWN alerts. It
mirrors what production tools like Prometheus Blackbox Exporter do.

### Rolling Time Windows

Metrics are computed over a configurable rolling window (default 24h). Using
`datetime('now', '-24 hours')` in SQLite ensures:

- Old incidents don't permanently affect current uptime numbers
- SLO calculations match industry practice (99.9% monthly uptime, etc.)
- You can query different windows (`?window_hours=168` for 7 days)

---

## 8. Configuration

All settings use environment variables with safe defaults.

| Variable | Default | Description |
|---|---|---|
| `CHECK_INTERVAL_SECONDS` | `30` | How often to run a full check cycle |
| `REQUEST_TIMEOUT_SECONDS` | `10` | Max seconds to wait for a response |
| `RETRY_COUNT` | `2` | How many times to retry before marking DOWN |
| `DATABASE_PATH` | `db/sre_monitor.db` | Path to the SQLite database file |

**Tuning guidance:**
- `CHECK_INTERVAL_SECONDS=15` for critical services, `60` for low-priority ones
- `REQUEST_TIMEOUT_SECONDS` should be ≥ your highest SLA threshold in seconds
- `RETRY_COUNT=0` if you want zero tolerance for failures (aggressive alerting)
- `RETRY_COUNT=3` for flaky networks where single-packet loss is common

---

## 9. Design Trade-offs

### Async in-process worker vs dedicated job runner

**Chosen:** asyncio background task in the same process as the API.

**Pro:** Zero extra infrastructure. One Docker container, one process, easy to reason about.

**Con:** If the API process crashes, monitoring stops. Worker can't scale independently.

**Production upgrade:** Run the worker as a separate container (same image, different CMD). Use a shared database volume. Consider APScheduler or a proper cron sidecar.

---

### SQLite vs PostgreSQL

**Chosen:** SQLite in WAL mode.

**Pro:** No connection management, no DB server to run, file is inspectable with any SQLite tool.

**Con:** Single writer limits throughput. Not suitable for distributed deployments.

**Production upgrade:** PostgreSQL + SQLAlchemy. The DB layer (`db/database.py`) uses raw SQL through a connection factory — swapping the connection is a contained change.

---

### Three-state vs more granular health

**Chosen:** HEALTHY / DEGRADED / DOWN.

**Pro:** Simple, universally understood, maps directly to traffic-light alerting.

**Con:** Doesn't capture all failure modes (e.g., partial failures, flapping services).

**Production upgrade:** Add a FLAPPING state (frequently oscillating between HEALTHY and DOWN). Add error budget tracking for proper SLO management.

---

### Server-rendered HTML dashboard vs React SPA

**Chosen:** Jinja2 templates served by FastAPI with vanilla JS for interactions.

**Pro:** No build step, no npm, one file per page, trivially deployable.

**Con:** Auto-refresh via `location.reload()` causes a full page load. No smooth real-time updates.

**Production upgrade:** Add a WebSocket endpoint (`/ws/status`) that pushes updates every N seconds. A few dozen lines of vanilla JS is all you need — no framework required.

---

### Soft delete vs hard delete

**Chosen:** Soft delete (set `enabled=0`).

**Pro:** Historical check logs are preserved. You can audit past incidents for removed services.

**Con:** Database grows over time; need a periodic cleanup job for truly removed services.

---

## 10. Limitations & Future Improvements

| Current Limitation | Improvement Path |
|---|---|
| No authentication | API key header check or OAuth2 via FastAPI security |
| Single check interval for all services | Per-service configurable intervals |
| HTTP only | DNS checks, TCP port checks, TLS certificate expiry |
| No alerting | Webhook notifications (Slack, PagerDuty) on state transitions |
| In-process worker | Separate worker container for independent scaling |
| SQLite single writer | PostgreSQL + connection pool |
| No historical trending | Time-series chart of avg response time per service |
| No flapping detection | State machine tracking oscillation between states |
| No on-call integration | PagerDuty / Opsgenie escalation on sustained DOWN |
| No SSL certificate monitoring | Alert when cert expires within 30 days |
| No rate limiting | `slowapi` middleware on write endpoints |

---

## 11. Interview Cheat-sheet

**"Walk me through the architecture."**
> FastAPI handles the REST API and HTML dashboard. On startup it creates an asyncio background task that runs a monitoring loop every N seconds. The loop concurrently probes all registered services using aiohttp, measures latency, retries failures with backoff, classifies each as HEALTHY/DEGRADED/DOWN, and appends the result to an append-only SQLite table. The API reads from that same table to serve metrics and the dashboard.

**"Why async for the worker?"**
> If we checked services synchronously, one service with a 10-second timeout would block all others. With asyncio.gather, all checks run concurrently — 50 services each timing out at 10s still complete the cycle in ~10s rather than 500s. It's the standard approach for I/O-bound concurrency in Python.

**"Explain your retry logic."**
> Before marking a service DOWN, we retry up to RETRY_COUNT times with exponential backoff (1s, 2s, 4s). This handles transient failures — packet loss, brief GC pauses, cold-start delays. The backoff prevents us from hammering a struggling service. Same pattern used by Prometheus Blackbox Exporter in production.

**"What's the difference between uptime and SLA compliance?"**
> Uptime is whether we got any valid HTTP response. SLA compliance is whether that response was fast enough. A service can be 100% "up" but 85% SLA compliant if responses are consistently slow. Both metrics matter — uptime measures reachability, SLA compliance measures whether users are actually getting good service.

**"Why append-only logs?"**
> Deleting or updating a failure row would artificially inflate your uptime numbers. Immutable time-series data gives you an honest audit trail. This is the same philosophy behind Kafka, append-only event sourcing, and how AWS CloudTrail works — log entries are facts, not mutable state.

**"How would you scale this?"**
> Run the monitoring worker as a separate container that shares the same DB volume. Switch SQLite to PostgreSQL. Add a time-series database (InfluxDB, Prometheus) for the raw metrics instead of SQLite, since TSDB is purpose-built for this workload. Put a proper job scheduler (Celery Beat) in front of the worker so check intervals can be configured per-service and the scheduler can be HA.

**"How does the DEGRADED state help avoid outages?"**
> When a database starts struggling, services slow down before they fail. DEGRADED catches this early-warning signal — a human or automated runbook can act before the service falls over completely. Binary up/down monitoring would miss this window entirely.
