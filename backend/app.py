"""
app.py — SRE Monitor API
=========================
FastAPI application providing the REST API, background monitoring worker,
and HTML dashboard for the Service Reliability Monitor.

Startup sequence:
  1. init_db()            — create SQLite tables if not present
  2. asyncio.create_task  — launch the background monitoring worker
  3. FastAPI routes       — serve API + HTML dashboard

The background worker (workers/monitor.py) runs concurrently with the API
in the same Python process using asyncio. This is acceptable for a portfolio
project. In production you'd run them as separate services so each can scale
independently and a crash in one doesn't affect the other.
"""

import asyncio
import os
from datetime import datetime, timezone

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse
from fastapi.templating import Jinja2Templates
from pydantic import BaseModel, Field, field_validator

from db.database import (create_service, delete_service, get_all_latest_status,
                          get_all_services, get_metrics, get_recent_logs,
                          get_service_by_id, init_db)
from utils.logger import get_logger
from workers.monitor import monitoring_loop

logger = get_logger("sre-monitor.api")

# ── FastAPI app ────────────────────────────────────────────────────────────────
app = FastAPI(
    title="SRE Monitor API",
    description=(
        "Service Reliability Monitor — tracks uptime, latency trends, "
        "and SLA compliance for HTTP endpoints."
    ),
    version="1.0.0",
)

templates = Jinja2Templates(directory="templates")

# ── CORS — allow the React frontend to call this API ──────────────────────────
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Lifecycle ──────────────────────────────────────────────────────────────────

@app.on_event("startup")
async def startup():
    """
    Runs once when the server starts.
    We initialise the DB then launch the monitoring worker as a background
    asyncio task. create_task schedules it concurrently — it won't block
    the API from accepting requests.
    """
    init_db()
    asyncio.create_task(monitoring_loop())
    logger.info("SRE Monitor started", extra={
        "event":    "startup",
        "db_path":  os.getenv("DATABASE_PATH", "db/sre_monitor.db"),
        "interval": os.getenv("CHECK_INTERVAL_SECONDS", "30"),
    })


# ── Pydantic schemas ──────────────────────────────────────────────────────────

class ServiceCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100, example="payment-api")
    url:  str = Field(..., example="https://httpbin.org/get")
    sla_threshold_ms: int = Field(
        default=1000,
        ge=50,
        le=30000,
        description="Response time SLA in milliseconds. Responses exceeding this are classified DEGRADED."
    )

    @field_validator("url")
    @classmethod
    def validate_url(cls, v: str) -> str:
        if not (v.startswith("http://") or v.startswith("https://")):
            raise ValueError("URL must start with http:// or https://")
        return v

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        # Strip whitespace and ensure name is useful
        v = v.strip()
        if not v:
            raise ValueError("Name cannot be blank")
        return v


# ── API Endpoints ──────────────────────────────────────────────────────────────

@app.post("/services", status_code=201, tags=["Services"])
def add_service(body: ServiceCreate):
    """
    **Register a new service endpoint for monitoring.**

    The background worker will pick it up on the next check cycle
    (within CHECK_INTERVAL_SECONDS seconds, default 30).

    - `name`: human-readable label for the service
    - `url`: the HTTP(S) endpoint to probe
    - `sla_threshold_ms`: responses exceeding this are classified DEGRADED
    """
    # Check for duplicate names to avoid confusion in the dashboard
    existing = [s for s in get_all_services() if s["name"] == body.name]
    if existing:
        raise HTTPException(
            status_code=409,
            detail=f"A service named '{body.name}' already exists. Use a unique name."
        )

    service = create_service(body.name, body.url, body.sla_threshold_ms)
    logger.info("Service added", extra={
        "event":      "service_added",
        "service":    body.name,
        "url":        body.url,
        "sla_ms":     body.sla_threshold_ms,
    })
    return service


@app.get("/services", tags=["Services"])
def list_services():
    """**List all enabled monitored services.**"""
    return {"services": get_all_services()}


@app.delete("/services/{service_id}", tags=["Services"])
def remove_service(service_id: int):
    """
    **Stop monitoring a service.**

    This performs a soft-delete (sets enabled=0) rather than removing the
    row. Historical check logs are preserved so uptime records remain intact.
    This is the operationally correct behaviour — you never want to lose
    incident history.
    """
    service = get_service_by_id(service_id)
    if not service:
        raise HTTPException(status_code=404, detail="Service not found")

    success = delete_service(service_id)
    if not success:
        raise HTTPException(status_code=500, detail="Delete failed")

    logger.info("Service removed", extra={
        "event":    "service_removed",
        "id":       service_id,
        "service":  service["name"],
    })
    return {"message": f"Service '{service['name']}' removed. Historical data retained."}


@app.get("/status", tags=["Monitoring"])
def get_status():
    """
    **System-wide health snapshot.**

    Returns the most recent check result for every enabled service.
    This is the endpoint a status page or alerting system would poll.
    One query, no loops — efficient even with dozens of services.
    """
    rows     = get_all_latest_status()
    total    = len(rows)
    healthy  = sum(1 for r in rows if r.get("classification") == "HEALTHY")
    degraded = sum(1 for r in rows if r.get("classification") == "DEGRADED")
    down     = sum(1 for r in rows if r.get("classification") == "DOWN")

    # Overall system status: worst-case of all services
    if down > 0:
        overall = "INCIDENT"
    elif degraded > 0:
        overall = "DEGRADED"
    elif total == 0:
        overall = "NO_SERVICES"
    else:
        overall = "OPERATIONAL"

    return {
        "overall_status":  overall,
        "summary": {
            "total":    total,
            "healthy":  healthy,
            "degraded": degraded,
            "down":     down,
        },
        "services": rows,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/metrics/{service_id}", tags=["Monitoring"])
def service_metrics(service_id: int, window_hours: int = 24):
    """
    **Detailed metrics for a single service.**

    - `window_hours`: rolling time window for metric calculation (default 24h)

    Returns uptime %, SLA compliance %, average/min/max response times,
    failure count, and timestamps of last success and failure.
    """
    service = get_service_by_id(service_id)
    if not service:
        raise HTTPException(status_code=404, detail="Service not found")

    metrics = get_metrics(service_id, window_hours=window_hours)
    return {
        "service":  service,
        "metrics":  metrics,
        "window_hours": window_hours,
    }


@app.get("/health", tags=["System"])
def health():
    """**Liveness probe.** Returns 200 when the API is running."""
    return {
        "status":    "ok",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


# ── HTML Dashboard ─────────────────────────────────────────────────────────────

@app.get("/dashboard", response_class=HTMLResponse, tags=["Dashboard"])
def dashboard(request: Request):
    """
    **Live monitoring dashboard.**

    Renders a server-side HTML page using Jinja2. No build step, no npm,
    no JavaScript framework — just pure HTML + a few lines of vanilla JS
    for form submission and auto-refresh.
    """
    status_rows = get_all_latest_status()

    # Enrich each service row with computed metrics and check history dots
    enriched = []
    for row in status_rows:
        sid     = row["id"]
        metrics = get_metrics(sid, window_hours=24)
        logs    = get_recent_logs(sid, limit=30)

        # Build the sparkline: last 30 check results as classification strings
        history = [l["classification"] for l in reversed(logs)]

        enriched.append({
            **row,
            "metrics": metrics,
            "history": history,
        })

    return templates.TemplateResponse("dashboard.html", {
        "request":  request,
        "services": enriched,
        "now":      datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC"),
    })


@app.get("/metrics/{service_id}/view", response_class=HTMLResponse, tags=["Dashboard"])
def metrics_view(request: Request, service_id: int):
    """
    **HTML metrics detail page for a single service.**
    Accessible from the dashboard via the 'Metrics' button.
    """
    service = get_service_by_id(service_id)
    if not service:
        raise HTTPException(status_code=404, detail="Service not found")

    metrics = get_metrics(service_id, window_hours=24)
    logs    = get_recent_logs(service_id, limit=100)

    # Latest check result for the status badge
    latest = logs[0] if logs else {"classification": "UNKNOWN", "status_code": None}

    return templates.TemplateResponse("metrics.html", {
        "request": request,
        "service": service,
        "m":       metrics,
        "logs":    logs,
        "latest":  latest,
    })
