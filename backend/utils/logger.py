"""
utils/logger.py — Structured JSON Logger
=========================================
Every log line is a complete, self-describing JSON object.

Why this matters for SRE:
  In production, logs flow into aggregation systems (Datadog, CloudWatch Logs
  Insights, Grafana Loki). These systems index structured fields, letting you
  write queries like:
    - "Show all DEGRADED events in the last hour"
    - "Alert when error_count > 5 in 5 minutes"
  With unstructured text logs you'd need fragile regex. With JSON you get
  first-class field access.

Usage:
    logger = get_logger(__name__)
    logger.warning("Slow response", extra={
        "event": "degraded",
        "service": "payment-api",
        "response_time_ms": 1850,
    })
"""

import json
import logging
import sys
from datetime import datetime, timezone


class JSONFormatter(logging.Formatter):
    """Serialise every LogRecord as a single JSON line to stdout."""

    _BUILT_IN_KEYS = {
        "name", "msg", "args", "levelname", "levelno", "pathname",
        "filename", "module", "exc_info", "exc_text", "stack_info",
        "lineno", "funcName", "created", "msecs", "relativeCreated",
        "thread", "threadName", "processName", "process", "message",
        "taskName",
    }

    def format(self, record: logging.LogRecord) -> str:
        record.message = record.getMessage()
        payload = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level":     record.levelname,
            "logger":    record.name,
            "message":   record.message,
        }
        # Attach any extra fields the caller injected
        extra = {k: v for k, v in record.__dict__.items()
                 if k not in self._BUILT_IN_KEYS}
        payload.update(extra)

        # Handle exception info cleanly
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)

        return json.dumps(payload)


def get_logger(name: str = "sre-monitor") -> logging.Logger:
    """Return a JSON-emitting logger. Call once per module."""
    logger = logging.getLogger(name)
    if not logger.handlers:
        handler = logging.StreamHandler(sys.stdout)
        handler.setFormatter(JSONFormatter())
        logger.addHandler(handler)
        logger.setLevel(logging.INFO)
        logger.propagate = False
    return logger
