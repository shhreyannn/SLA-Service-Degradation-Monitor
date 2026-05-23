# SRE Monitor — Service Reliability Platform

A production-style **Service Reliability Monitor** that continuously probes HTTP endpoints, classifies their health, tracks uptime and latency over time, and evaluates SLA compliance.

---

## Architecture

```
┌──────────────────────────┐         ┌──────────────────────────────┐
│   React Dashboard (UI)   │───API──▶│   FastAPI Backend (Render)   │
│   Vite · Tailwind · TS   │         │   Async Worker · SQLite      │
└──────────────────────────┘         └──────────┬───────────────────┘
                                                │ Health Checks
                                                ▼
                                     ┌──────────────────────┐
                                     │  Monitored Endpoints  │
                                     │  (any HTTP/HTTPS URL) │
                                     └──────────────────────┘
```

## Features

- **Three-state health model** — Healthy / Degraded / Down
- **Per-service SLA thresholds** — configurable latency budgets per endpoint
- **Real-time dashboard** — auto-refreshes every 15 seconds
- **Background monitoring worker** — async concurrent checks with retry & exponential backoff
- **Rolling metrics** — uptime %, SLA compliance %, min/avg/max latency over 24h windows
- **Structured JSON logging** — production-grade observability

## Health Classification

| State | Condition |
|-------|-----------|
| ✅ **Healthy** | Response received within SLA threshold |
| ⚠️ **Degraded** | Response received but exceeds SLA threshold |
| 🔴 **Down** | No response after retries |

## Tech Stack

### Frontend
- React 18 + TypeScript
- Vite
- Tailwind CSS + shadcn/ui
- React Query (TanStack) — data fetching with auto-refresh
- Recharts — data visualization

### Backend
- Python 3.11 + FastAPI
- aiohttp — async HTTP client for concurrent health checks
- SQLite (WAL mode) — lightweight persistence
- Docker — containerized deployment

## Project Structure

```
├── src/                    # React frontend
│   ├── components/         # UI components
│   ├── hooks/              # React Query hooks
│   ├── lib/                # API client & utilities
│   └── pages/              # Page components
│
├── backend/                # Python FastAPI backend
│   ├── app.py              # FastAPI application & routes
│   ├── db/database.py      # SQLite persistence layer
│   ├── workers/monitor.py  # Async background health checker
│   ├── utils/classifier.py # Health classification logic
│   ├── utils/logger.py     # Structured JSON logger
│   ├── templates/          # Jinja2 HTML templates
│   ├── Dockerfile          # Container configuration
│   └── requirements.txt    # Python dependencies
```

## Getting Started

### Frontend

```bash
npm install
npm run dev
```

Set `VITE_API_BASE_URL` in `.env` to point to your backend:

```
VITE_API_BASE_URL=https://your-backend.onrender.com
```

### Backend

```bash
cd backend
pip install -r requirements.txt
uvicorn app:app --host 0.0.0.0 --port 8000
```

### Docker

```bash
cd backend
docker build -t sre-monitor .
docker run -p 8000:8000 sre-monitor
```

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/services` | Register a new endpoint to monitor |
| `GET` | `/services` | List all monitored services |
| `DELETE` | `/services/{id}` | Stop monitoring a service |
| `GET` | `/status` | System-wide health snapshot |
| `GET` | `/metrics/{id}` | Detailed metrics for a service |
| `GET` | `/health` | API liveness probe |

## Configuration

| Variable | Default | Description |
|----------|---------|-------------|
| `CHECK_INTERVAL_SECONDS` | `30` | How often to check each service |
| `REQUEST_TIMEOUT_SECONDS` | `10` | HTTP request timeout |
| `RETRY_COUNT` | `2` | Retries before marking DOWN |
| `DATABASE_PATH` | `db/sre_monitor.db` | SQLite database location |

## Deployment

- **Frontend** → Any static hosting (Vercel, Netlify, etc.)
- **Backend** → Render, Railway, Fly.io, or any Docker host

## License

MIT
