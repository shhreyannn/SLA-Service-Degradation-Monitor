"""
utils/classifier.py — Service Health Classification
=====================================================
Implements the three-state health model used throughout the SRE monitor.

The three states mirror what most modern SRE teams use:

  HEALTHY   → service is behaving within its SLA contract
  DEGRADED  → service is responding but violating its latency SLA.
              This is a *warning* state — the service hasn't failed yet,
              but latency often precedes full outages. Catching DEGRADED
              early is the whole point of proactive SRE monitoring.
  DOWN      → service is unreachable after all retries are exhausted.

Why three states instead of just up/down?
  Binary up/down monitoring misses an entire class of reliability problems.
  A service that responds in 8 seconds isn't "down" — but it might as well
  be from a user experience perspective. DEGRADED captures this middle ground
  and gives SREs a chance to act before users notice.

This module is intentionally pure (no I/O) so it can be tested in isolation.
"""


def classify(
    success: bool,
    response_time_ms: float,
    sla_threshold_ms: int
) -> str:
    """
    Classify a single check result into HEALTHY, DEGRADED, or DOWN.

    Args:
        success:           True if we received ANY HTTP response from the server.
                           False if the connection timed out, was refused, or DNS failed.
        response_time_ms:  How long the request took, in milliseconds.
        sla_threshold_ms:  The SLA latency budget for this service.

    Returns:
        One of: "HEALTHY", "DEGRADED", "DOWN"

    Classification rules (applied in order):
      1. If success is False → DOWN (no response received at all)
      2. If response_time_ms > sla_threshold_ms → DEGRADED (slow response)
      3. Otherwise → HEALTHY
    """
    if not success:
        return "DOWN"

    if response_time_ms > sla_threshold_ms:
        return "DEGRADED"

    return "HEALTHY"


def is_http_success(status_code: int | None) -> bool:
    """
    Determine if an HTTP status code counts as "the server is up".

    For uptime monitoring purposes, ANY HTTP response means the server
    is reachable and running. Even a 403 Forbidden or 500 Internal Server
    Error means the server process is alive and responding to connections.

    The distinction matters:
      - 403: Server is UP but blocking our request (WAF, bot protection, auth)
      - 500: Server is UP but has an application error
      - None: Server is DOWN — connection refused, DNS failure, timeout

    Many websites (e.g., those behind Cloudflare, WAFs, or with bot
    protection) return 403 or 406 to requests without proper headers.
    Marking these as DOWN would produce false alerts.

    If you need to monitor for application-level errors (5xx), that
    should be a separate "error rate" metric, not an uptime check.
    """
    if status_code is None:
        return False
    # Any HTTP response (1xx-5xx) means the server is reachable
    return 100 <= status_code < 600
