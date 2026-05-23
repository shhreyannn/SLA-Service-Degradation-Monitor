"""
workers/monitor.py — Async Background Health Check Worker
==========================================================
Runs continuously in the background, polling every monitored service
at a configurable interval. This is the heart of the SRE monitor.

Architecture decision — why async?
  We monitor potentially dozens of services simultaneously. If we used
  synchronous (blocking) requests, we'd have to check them one by one
  and a single slow service (e.g., 30s timeout) would block all others.
  With asyncio + aiohttp, all checks run concurrently — a 30s timeout
  on one service doesn't delay checks for any other.

Retry logic:
  Real reliability engineering acknowledges transient failures. A single
  failed request might be a blip — packet loss, brief GC pause, etc.
  We retry up to RETRY_COUNT times (default 2) before classifying as DOWN.
  Between retries we apply exponential backoff to avoid hammering a
  struggling service. This matches what tools like Prometheus Blackbox
  Exporter do in production.

Why not use Celery or a proper job scheduler?
  For a portfolio project, asyncio background tasks are transparent and
  require zero additional infrastructure. In production you'd use a
  dedicated scheduler (APScheduler, Celery Beat, or a sidecar cron job)
  so the monitoring worker can scale independently of the API.
"""

import asyncio
import os
import time
from datetime import datetime, timezone

import aiohttp

from db.database import get_all_services, insert_check_log
from utils.classifier import classify, is_http_success
from utils.logger import get_logger

logger = get_logger("sre-monitor.worker")

# ── Configuration from environment variables ──────────────────────────────────
CHECK_INTERVAL_SECONDS  = int(os.getenv("CHECK_INTERVAL_SECONDS", "30"))
REQUEST_TIMEOUT_SECONDS = int(os.getenv("REQUEST_TIMEOUT_SECONDS", "10"))
RETRY_COUNT             = int(os.getenv("RETRY_COUNT", "2"))


async def check_service(session: aiohttp.ClientSession, service: dict) -> dict:
    """
    Perform a health check on a single service, with retries.

    Returns a result dict describing the outcome of this check cycle.
    The retry loop implements exponential backoff:
      attempt 0: immediate
      attempt 1: wait 1s
      attempt 2: wait 2s
    This prevents a struggling service from being hammered.
    """
    service_id       = service["id"]
    service_name     = service["name"]
    url              = service["url"]
    sla_threshold_ms = service["sla_threshold_ms"]
    timeout          = aiohttp.ClientTimeout(total=REQUEST_TIMEOUT_SECONDS)

    last_error  = None
    status_code = None

    for attempt in range(RETRY_COUNT + 1):  # attempts: 0, 1, 2

        # Exponential backoff between retries (not before the first attempt)
        if attempt > 0:
            backoff = 2 ** (attempt - 1)   # 1s, 2s, 4s…
            logger.info(f"Retry {attempt}/{RETRY_COUNT} for {service_name}", extra={
                "event":        "retry",
                "service":      service_name,
                "service_id":   service_id,
                "attempt":      attempt,
                "backoff_secs": backoff,
                "url":          url,
            })
            await asyncio.sleep(backoff)

        start_ns = time.perf_counter_ns()

        try:
            async with session.get(url, timeout=timeout, allow_redirects=True) as resp:
                response_time_ms = (time.perf_counter_ns() - start_ns) / 1_000_000
                status_code      = resp.status
                success          = is_http_success(status_code)

                if success:
                    # Got a good response — no need to retry
                    break
                else:
                    last_error = f"HTTP {status_code}"
                    logger.warning("Non-success HTTP status", extra={
                        "event":           "http_error",
                        "service":         service_name,
                        "service_id":      service_id,
                        "status_code":     status_code,
                        "response_time_ms": round(response_time_ms, 2),
                        "attempt":         attempt,
                    })

        except asyncio.TimeoutError:
            response_time_ms = (time.perf_counter_ns() - start_ns) / 1_000_000
            success          = False
            last_error       = f"Timeout after {REQUEST_TIMEOUT_SECONDS}s"
            logger.warning("Request timed out", extra={
                "event":      "timeout",
                "service":    service_name,
                "service_id": service_id,
                "timeout_s":  REQUEST_TIMEOUT_SECONDS,
                "attempt":    attempt,
            })

        except aiohttp.ClientConnectorError as exc:
            response_time_ms = (time.perf_counter_ns() - start_ns) / 1_000_000
            success          = False
            last_error       = f"Connection error: {exc}"
            logger.warning("Connection failed", extra={
                "event":      "connection_error",
                "service":    service_name,
                "service_id": service_id,
                "error":      str(exc),
                "attempt":    attempt,
            })

        except Exception as exc:
            response_time_ms = (time.perf_counter_ns() - start_ns) / 1_000_000
            success          = False
            last_error       = str(exc)
            logger.error("Unexpected error during check", extra={
                "event":      "check_error",
                "service":    service_name,
                "service_id": service_id,
                "error":      str(exc),
                "attempt":    attempt,
            })

    # ── Classify and log ──────────────────────────────────────────────────────
    classification = classify(success, response_time_ms, sla_threshold_ms)
    timestamp      = datetime.now(timezone.utc).isoformat()

    insert_check_log(
        service_id       = service_id,
        timestamp        = timestamp,
        status_code      = status_code,
        response_time_ms = response_time_ms,
        success          = success,
        classification   = classification,
        error_message    = last_error if not success else None,
    )

    # Emit a structured log line for every check so operators can stream logs
    # and immediately see what the monitor is doing
    log_payload = {
        "event":             "check_complete",
        "service":           service_name,
        "service_id":        service_id,
        "url":               url,
        "classification":    classification,
        "status_code":       status_code,
        "response_time_ms":  round(response_time_ms, 2),
        "sla_threshold_ms":  sla_threshold_ms,
        "success":           success,
        "timestamp":         timestamp,
    }
    if not success:
        log_payload["error"] = last_error

    if classification == "DOWN":
        logger.error(f"[DOWN] {service_name} is unreachable", extra=log_payload)
    elif classification == "DEGRADED":
        logger.warning(f"[DEGRADED] {service_name} is slow ({response_time_ms:.0f}ms > {sla_threshold_ms}ms SLA)", extra=log_payload)
    else:
        logger.info(f"[HEALTHY] {service_name} responded in {response_time_ms:.0f}ms", extra=log_payload)

    return {"service_id": service_id, "classification": classification,
            "response_time_ms": response_time_ms}


async def run_check_cycle():
    """
    Run one complete check cycle across all enabled services concurrently.

    We use a single aiohttp session per cycle (shared connection pool)
    and gather all checks as concurrent coroutines. asyncio.gather runs
    them concurrently — if we have 20 services each with a 10s timeout,
    the whole cycle still completes in ~10s rather than ~200s.
    """
    services = get_all_services()
    if not services:
        logger.info("No services configured — skipping cycle", extra={"event": "cycle_skip"})
        return

    logger.info(f"Starting check cycle for {len(services)} service(s)", extra={
        "event":           "cycle_start",
        "service_count":   len(services),
        "check_interval":  CHECK_INTERVAL_SECONDS,
    })

    # Use a realistic User-Agent to avoid being blocked by WAFs and bot
    # protection systems. Many websites (Cloudflare, university sites, etc.)
    # reject requests from default aiohttp/python User-Agents.
    headers = {
        "User-Agent": "Mozilla/5.0 (compatible; SREMonitor/1.0; +https://github.com/sre-monitor)",
        "Accept": "text/html,application/json,*/*",
    }
    connector = aiohttp.TCPConnector(ssl=False)  # ssl=False accepts self-signed certs
    async with aiohttp.ClientSession(connector=connector, headers=headers) as session:
        tasks   = [check_service(session, svc) for svc in services]
        results = await asyncio.gather(*tasks, return_exceptions=True)

    # Count outcomes for the cycle summary log
    healthy  = sum(1 for r in results if isinstance(r, dict) and r.get("classification") == "HEALTHY")
    degraded = sum(1 for r in results if isinstance(r, dict) and r.get("classification") == "DEGRADED")
    down     = sum(1 for r in results if isinstance(r, dict) and r.get("classification") == "DOWN")
    errors   = sum(1 for r in results if isinstance(r, Exception))

    logger.info("Check cycle complete", extra={
        "event":    "cycle_complete",
        "healthy":  healthy,
        "degraded": degraded,
        "down":     down,
        "errors":   errors,
    })


async def monitoring_loop():
    """
    Infinite loop that runs check cycles on a fixed interval.

    Why sleep AFTER the cycle instead of using a fixed-rate timer?
      A fixed-rate timer (e.g., "run at :00, :30, :60") can cause cycles
      to overlap if a cycle takes longer than the interval (e.g., many
      services with long timeouts). Sleeping after completion ensures
      cycles never overlap, which is simpler and avoids database contention.
    """
    logger.info("Monitoring worker started", extra={
        "event":           "worker_start",
        "interval_secs":   CHECK_INTERVAL_SECONDS,
        "timeout_secs":    REQUEST_TIMEOUT_SECONDS,
        "retry_count":     RETRY_COUNT,
    })

    while True:
        try:
            await run_check_cycle()
        except Exception as exc:
            # Catch-all so a bug in one cycle doesn't kill the entire worker
            logger.error("Check cycle crashed — will retry next interval", extra={
                "event": "cycle_crash",
                "error": str(exc),
            })

        await asyncio.sleep(CHECK_INTERVAL_SECONDS)
