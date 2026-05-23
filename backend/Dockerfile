# ── Stage 1: dependency builder ───────────────────────────────────────────────
# Separate build stage means the final image doesn't carry pip's cache
# or build tools — keeps the runtime image lean.
FROM python:3.11-slim AS builder

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir --prefix=/install -r requirements.txt


# ── Stage 2: runtime image ────────────────────────────────────────────────────
FROM python:3.11-slim

# Create a non-root user — running as root in containers is a security risk
RUN addgroup --system sre && adduser --system --ingroup sre sreuser

WORKDIR /app

# Copy installed Python packages from builder
COPY --from=builder /install /usr/local

# Copy application source
COPY . .

# Create writable directories for the SQLite database
# The db/ directory is separate so you can mount it as a Docker volume
# to persist data across container restarts
RUN mkdir -p db && chown -R sreuser:sre /app

USER sreuser

EXPOSE 8000

# ── Environment variable defaults ─────────────────────────────────────────────
# Every value here can be overridden with `docker run -e VAR=value`
ENV CHECK_INTERVAL_SECONDS=30   \
    REQUEST_TIMEOUT_SECONDS=10  \
    RETRY_COUNT=2               \
    DATABASE_PATH=db/sre_monitor.db

# Health check — Docker marks container unhealthy if this fails
# --start-period gives the app time to start before health checks begin
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/health')"

# Start with a single worker for the demo.
# In production: gunicorn with multiple uvicorn workers behind a load balancer.
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
