# 📈 Time-Series Analytics API

A production-grade backend service for ingesting, storing, and analyzing high-volume time-series event data. Built with Node.js (Express), PostgreSQL, and Redis.

## 🏗 Architecture

```
Client → POST /events → Rate Limiter (Redis ZSET) → raw_events table
Client → GET  /analytics → Query Router → hourly_stats / daily_stats / raw_events
Client → GET  /dashboard/summary → Redis Cache (60s TTL) → hourly_stats

Background Workers (node-cron):
  ├── Hourly Aggregation  (*/5 * * * *)  → raw_events → hourly_stats (UPSERT)
  ├── Daily Aggregation   (0 0 * * *)    → hourly_stats → daily_stats (UPSERT)
  └── Data Retention      (0 2 * * *)    → DELETE raw_events older than 30 days
```

## 📋 Requirements

- Docker & Docker Compose
- Node.js ≥ 20 (for local dev/tests)

## 🚀 Quick Start

```bash
# 1. Clone and enter the project
git clone <repo-url>
cd time-series-analytics-api

# 2. Install dependencies (for local tests/bench)
npm install

# 3. Start all services (API + PostgreSQL + Redis)
docker-compose up -d --build

# 4. Verify health
curl http://localhost:8000/health
```

## 📡 API Reference

### POST /events

Ingests a time-series event.

```bash
curl -X POST http://localhost:8000/events \
  -H "Content-Type: application/json" \
  -d '{"event_type":"pageview","timestamp":"2023-10-01T14:30:00Z","metadata":{"url":"/home"}}'
```

**Request Body:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `event_type` | string | ✅ | Event category (max 50 chars) |
| `timestamp` | ISO 8601 | ❌ | Defaults to server time |
| `metadata` | object | ❌ | Arbitrary JSON payload |

**Responses:** `201 Created` | `400 Bad Request` | `429 Too Many Requests`

---

### GET /analytics

Returns aggregated event data with intelligent query routing.

```bash
curl "http://localhost:8000/analytics?start_date=2023-10-01T00:00:00Z&end_date=2023-10-02T00:00:00Z&interval=hour&event_type=pageview"
```

**Query Parameters:**
| Param | Required | Values |
|-------|----------|--------|
| `start_date` | ✅ | ISO 8601 |
| `end_date` | ✅ | ISO 8601 |
| `interval` | ✅ | `hour` or `day` |
| `event_type` | ❌ | Filter by type |

**Response:**
```json
[
  {"bucket": "2023-10-01T14:00:00.000Z", "event_type": "pageview", "count": 1540}
]
```

---

### GET /dashboard/summary

Returns total event counts for the last 24 hours. **Cached in Redis for 60 seconds.**

```bash
curl http://localhost:8000/dashboard/summary
```

**Response:**
```json
{
  "metrics": [
    {"event_type": "pageview", "last_24h_count": 45000},
    {"event_type": "signup", "last_24h_count": 120}
  ]
}
```

**Headers:** `X-Cache: HIT | MISS`

## 🗄 Database Schema

```sql
-- Raw time-series events (append-only)
raw_events (
  id UUID PK, event_type VARCHAR(50),
  timestamp TIMESTAMPTZ NOT NULL,  -- indexed
  metadata JSONB
)

-- Hourly pre-aggregated summaries
hourly_stats (
  bucket_time TIMESTAMPTZ, event_type VARCHAR(50), event_count INT,
  UNIQUE(bucket_time, event_type)  -- enables idempotent UPSERT
)

-- Daily pre-aggregated summaries (aggregated from hourly, not raw)
daily_stats (
  bucket_date DATE, event_type VARCHAR(50), event_count INT,
  UNIQUE(bucket_date, event_type)
)
```

## 🛡 Rate Limiting

Sliding-window algorithm using Redis ZSETs:
- **Limit:** 200 requests per 60-second rolling window per client IP
- **Response:** `429 Too Many Requests` with `Retry-After: 60` header
- **Headers:** `X-RateLimit-Limit`, `X-RateLimit-Remaining`

## ⚙️ Configuration

Copy `.env.example` to `.env` and configure:

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `8000` | API server port |
| `DB_HOST` | `localhost` | PostgreSQL host |
| `DB_USER` | `analytics_user` | PostgreSQL user |
| `DB_PASSWORD` | `password` | PostgreSQL password |
| `DB_NAME` | `analytics_db` | Database name |
| `REDIS_HOST` | `localhost` | Redis host |
| `RATE_LIMIT_MAX` | `200` | Requests per window |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Window size in ms |
| `CACHE_TTL_SECONDS` | `60` | Dashboard cache TTL |
| `DATA_RETENTION_DAYS` | `30` | Raw event retention |

## 🧪 Testing

```bash
# Run all tests with coverage report
npm run test:coverage

# Unit tests only (no DB/Redis needed)
npm run test:unit

# Integration tests (no DB/Redis needed — all mocked)
npm run test:integration
```

Coverage threshold: **80% lines** for all `src/` files.

## 📊 Benchmark

```bash
# Must have the API running first (docker-compose up -d)
node scripts/load_test.js
```

Seeds 5,000 events and benchmarks p50/p95/p99 latency. Asserts p95 < 500ms.

## 🔄 Background Workers

| Worker | Schedule | Action |
|--------|----------|--------|
| Hourly Aggregation | Every 5 minutes | UPSERT raw → hourly_stats |
| Daily Aggregation | Midnight UTC | UPSERT hourly → daily_stats |
| Data Retention | 2 AM UTC | DELETE raw_events > 30 days |

All workers are **idempotent** — safe to run multiple times for the same window.

## 📦 Project Structure

```
src/
├── api/
│   ├── middleware/     # rateLimitMiddleware, cacheMiddleware
│   └── routes/         # events.js, analytics.js
├── config/             # Centralized config from env vars
├── models/             # db.js, migrations.js, eventModel.js, statsModel.js
├── services/           # eventService.js, analyticsService.js
├── utils/              # rateLimiter.js, cache.js, validators.js, redis.js
└── workers/            # hourlyAggregation.js, dailyAggregation.js, dataRetention.js
tests/
├── integration/        # events.test.js, analytics.test.js
└── unit/
    ├── services/       # analyticsService.test.js
    ├── utils/          # rateLimiter.test.js, validators.test.js
    └── workers/        # hourlyAggregation.test.js, dailyAggregation.test.js
scripts/
└── load_test.js        # Benchmark script
```
