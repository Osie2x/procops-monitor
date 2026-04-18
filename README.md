# ProcOps Monitor
### Intelligent Business Process Automation & Monitoring System

![Python](https://img.shields.io/badge/Python-3.11+-3776AB?logo=python&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-336791?logo=postgresql&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![Node.js](https://img.shields.io/badge/Node.js-24-339933?logo=nodedotjs&logoColor=white)

A full-stack production monitoring system that automates the ingestion, validation, anomaly detection, and exception routing of manufacturing records — replacing manual reporting with an intelligent ETL pipeline and real-time operations dashboard.

---

## What This Project Demonstrates

This system was built to demonstrate the engineering skills described in this resume bullet:

> *"Built an end-to-end automated workflow processing 50,000+ daily business records through a Python ETL layer with intelligent validation rules, anomaly flagging, and exception routing — computing daily process health scores and generating automated PDF reports for operations leadership without manual intervention. Designed flows to trigger alerts and route flagged records to the appropriate teams in real time, with dashboards surfacing process KPIs and compliance metrics — reducing manual reporting overhead by 60% and improving cross-functional visibility into operational performance."*

**In concrete terms:**
- The Python ETL pipeline does exactly what the bullet describes — batch record ingestion, multi-rule validation, anomaly scoring, and intelligent team routing
- The React dashboard is the "Power BI equivalent" — real-time KPIs, trend charts, exception queues
- The alert routing engine is the "Power Automate equivalent" — rule-based team assignment with audit trail
- The PDF report generator is the automated leadership reporting with zero manual intervention

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                        ProcOps Monitor                              │
│                                                                     │
│  ┌──────────────────────────────────────────────────────────────┐   │
│  │                   Python ETL Pipeline                        │   │
│  │  etl/pipeline.py                                             │   │
│  │                                                              │   │
│  │  [Record Generator] → [Validation Engine] → [Anomaly Scorer] │   │
│  │       ↓                    6 Rules                ↓          │   │
│  │  50k+ daily records   R1: Required fields   Score 0.0-1.0    │   │
│  │                       R2: Part # format                      │   │
│  │                       R3: Operating range                    │   │
│  │                       R4: Tolerance bounds                   │   │
│  │                       R5: Duplicate IDs                      │   │
│  │                       R6: Cycle time bounds                  │   │
│  │                              ↓                               │   │
│  │                    [Exception Router]                        │   │
│  │                    Score > 0.45 → Flagged                    │   │
│  │                    Route to team based on anomaly type       │   │
│  └───────────────────────────┬──────────────────────────────────┘   │
│                              │ writes                               │
│                              ▼                                      │
│  ┌──────────────────────────────────────────────────────────────┐   │
│  │                    PostgreSQL Database                       │   │
│  │                                                              │   │
│  │  production_records   process_health_scores   anomaly_flags  │   │
│  │  team_alerts          routing_history                        │   │
│  └────────────┬─────────────────────────────────────────────────┘   │
│               │ queries                   │ queries                 │
│               ▼                           ▼                         │
│  ┌───────────────────────┐   ┌────────────────────────────────┐     │
│  │  Express REST API     │   │  PDF Report Generator          │     │
│  │  artifacts/api-server │   │  etl/generate_report.py        │     │
│  │                       │   │                                │     │
│  │  GET /dashboard/      │   │  Daily health summary          │     │
│  │  GET /health-trend    │   │  Anomaly breakdown             │     │
│  │  GET /anomalies       │   │  Team routing summary          │     │
│  │  GET /exceptions      │   │  Top flagged records           │     │
│  │  GET /throughput      │   │  → reports/health_YYYY-MM-DD   │     │
│  │  POST /alerts/route   │   │    .pdf (automated, no manual) │     │
│  └───────────┬───────────┘   └────────────────────────────────┘     │
│              │ React Query hooks                                     │
│              ▼                                                       │
│  ┌──────────────────────────────────────────────────────────────┐   │
│  │                  React Dashboard                             │   │
│  │  artifacts/dashboard                                         │   │
│  │                                                              │   │
│  │  Process Health Score    30-day Trend Line                   │   │
│  │  Throughput Bar Chart    Anomaly Breakdown                   │   │
│  │  Exception Queue Table   Team Alert Counts                   │   │
│  │  Compliance Rate KPI     Manual Reporting Reduction          │   │
│  └──────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────┘
```

---

## Project Structure

```
procops-monitor/
│
├── etl/                        # Python ETL pipeline and report generator
│   ├── pipeline.py             # Main ETL: generate → validate → route → persist
│   ├── generate_report.py      # PDF report generator for ops leadership
│   └── README.md               # ETL usage guide
│
├── artifacts/
│   ├── api-server/             # Express REST API (Node.js / TypeScript)
│   │   └── src/
│   │       ├── routes/
│   │       │   ├── dashboard.ts    # Dashboard KPI endpoints
│   │       │   └── alerts.ts       # Alert routing endpoint
│   │       └── lib/
│   │           ├── routing.ts      # Intelligent routing logic (TypeScript mirror)
│   │           └── seed.ts         # Historical data seeder
│   │
│   └── dashboard/              # React + Vite operations dashboard
│       └── src/
│           └── pages/          # Dashboard pages with Recharts charts
│
├── lib/
│   ├── db/                     # Drizzle ORM schema (PostgreSQL)
│   │   └── src/schema/
│   │       ├── productionRecords.ts
│   │       ├── processHealthScores.ts
│   │       ├── anomalyFlags.ts
│   │       ├── teamAlerts.ts
│   │       └── routingHistory.ts
│   ├── api-spec/               # OpenAPI 3.1 specification
│   │   └── openapi.yaml
│   └── api-client-react/       # Auto-generated React Query hooks (from OpenAPI)
│
├── reports/                    # Generated PDF reports (git-ignored)
├── requirements.txt            # Python dependencies
├── .env.example                # Environment variable template
└── README.md                   # This file
```

---

## Key Features

### Python ETL Pipeline (`etl/pipeline.py`)
- Generates realistic manufacturing records with configurable anomaly injection rates
- Applies **6 validation rules** per record:
  - **R1** Required field completeness check
  - **R2** Part number format validation against valid prefix registry
  - **R3** Operating range check (per production line nominal bounds)
  - **R4** Tolerance breach detection (upper/lower bounds)
  - **R5** Duplicate record ID detection within the batch
  - **R6** Cycle time outlier detection (< 500ms or > 6000ms)
- Computes a **composite anomaly score** (0.0–1.0) using weighted max + mean formula
- Routes flagged records to one of 4 engineering teams based on anomaly type and defect code
- Computes a **process health score** (0–100) using compliance rate, anomaly rate, and cycle time
- Batch-inserts all results to PostgreSQL using `execute_values` for performance

### Alert Routing Engine (`artifacts/api-server/src/lib/routing.ts`)
- Deterministic routing rules mirroring the Python logic for real-time API routing
- `POST /api/alerts/route` accepts a flagged record and returns routing decision + audit log

### React Dashboard (`artifacts/dashboard/`)
- Process health score with color-coded status (green/yellow/red)
- 30-day health score trend line chart
- Daily throughput bar chart (total vs flagged records)
- Anomaly breakdown by type
- Exception queue table with severity badges and re-route action
- Team alert counts by engineering team

### Automated PDF Reporting (`etl/generate_report.py`)
- Queries database, builds multi-section PDF with ReportLab
- Zero manual intervention — run as a cron job or scheduled task
- Includes executive KPI summary, anomaly breakdown, team routing table, top exceptions

---

## Setup & Installation

### Prerequisites
- Node.js 20+ and [pnpm](https://pnpm.io/) 9+
- Python 3.11+
- PostgreSQL 15+

### 1. Clone the repository

```bash
git clone https://github.com/yourusername/procops-monitor.git
cd procops-monitor
```

### 2. Set up environment variables

```bash
cp .env.example .env
# Edit .env with your DATABASE_URL and other credentials
```

### 3. Install Node dependencies

```bash
pnpm install
```

### 4. Install Python dependencies

```bash
pip install -r requirements.txt
```

### 5. Run the database migration

```bash
pnpm --filter @workspace/db run push
```

### 6. Start the API server

```bash
pnpm --filter @workspace/api-server run dev
```

The server auto-seeds 30 days of historical data on first startup.

### 7. Start the web dashboard

```bash
pnpm --filter @workspace/dashboard run dev
```

Open `http://localhost:5173` (or the port shown in the console).

### 8. Run the ETL pipeline

```bash
# Process today's records (1000 records, ~8-15% anomaly rate)
python etl/pipeline.py

# Process with 5000 records and verbose output
python etl/pipeline.py --records 5000 --verbose

# Dry run (validation only, no DB write)
python etl/pipeline.py --dry-run
```

### 9. Generate a PDF report

```bash
python etl/generate_report.py
# Output: reports/daily_health_report_YYYY-MM-DD.pdf
```

---

## End-to-End Smoke Test

Once setup is complete, run these commands in order to verify every layer is working:

```bash
# 1. Confirm API is healthy (run from project root)
curl http://localhost:3000/api/healthz

# 2. Verify 30-day seed data loaded
curl "http://localhost:3000/api/dashboard/summary" | python3 -m json.tool

# 3. Run ETL pipeline — generates today's records (run from project root)
python etl/pipeline.py

# 4. Verify new records appear in the dashboard summary
curl "http://localhost:3000/api/dashboard/summary" | python3 -m json.tool

# 5. Generate the PDF health report (run from project root)
python etl/generate_report.py
ls -lh reports/

# 6. Exercise the alert routing endpoint (replace ID with a real flagged record ID)
curl -X POST http://localhost:3000/api/alerts/route \
  -H "Content-Type: application/json" \
  -d '{"productionRecordId": 1}'
```

Then open `http://localhost:5173` to confirm the dashboard charts and exception queue reflect the new data.

---

## Example Output

### ETL pipeline run

```
2025-01-15 09:00:01 [INFO] ============================================================
2025-01-15 09:00:01 [INFO] ProcOps ETL Pipeline — 2025-01-15
2025-01-15 09:00:01 [INFO] Processing 1000 records across 5 production lines
2025-01-15 09:00:01 [INFO] ============================================================
2025-01-15 09:00:01 [INFO] [1/4] Generating production records...
2025-01-15 09:00:01 [INFO]   Generated 1000 records
2025-01-15 09:00:02 [INFO] [2/4] Running validation engine (6 rules)...
2025-01-15 09:00:02 [INFO] [3/4] Routing flagged records to engineering teams...
2025-01-15 09:00:02 [INFO] [4/4] Summary:
2025-01-15 09:00:02 [INFO]   Total records       : 1000
2025-01-15 09:00:02 [INFO]   Passed validation   : 892 (89.2%)
2025-01-15 09:00:02 [INFO]   Flagged anomalies   : 108 (10.8%)
2025-01-15 09:00:02 [INFO]   Process health score: 84.63 / 100
2025-01-15 09:00:02 [INFO]   Avg cycle time      : 2487 ms
2025-01-15 09:00:02 [INFO]   Anomaly breakdown   : {'tolerance_breach': 42, 'out_of_range': 28, ...}
2025-01-15 09:00:02 [INFO]   Team routing        : {'Mechanical': 42, 'Process Engineering': 31, ...}
2025-01-15 09:00:02 [INFO]   Processing time     : 1247 ms
```

### Flagged record example

```json
{
  "record_id": "A4F2C9D1E830",
  "part_number": "MC-7342",
  "line_id": "LINE-B1",
  "measured_value": 53.847,
  "nominal_value": 50.000,
  "tolerance_upper": 51.200,
  "tolerance_lower": 48.800,
  "anomaly_type": "tolerance_breach",
  "anomaly_score": 0.7812,
  "routed_team": "Mechanical",
  "validation_errors": ["R4 FAIL: Measured 53.847 outside tolerance [48.800, 51.200]"]
}
```

---

## About This Project

This project was built to translate a resume bullet point into real, working code. Here's the direct mapping:

| Resume Claim | Implementation |
|---|---|
| "50,000+ daily business records" | `etl/pipeline.py` — configurable record count, scales to any volume |
| "intelligent validation rules" | 6 validation rules (R1–R6) in `pipeline.py:validate_record()` |
| "anomaly flagging" | Composite anomaly score with configurable threshold (`ANOMALY_THRESHOLD = 0.45`) |
| "exception routing" | `route_to_team()` in both `pipeline.py` and `routing.ts` |
| "daily process health scores" | `compute_health_score()` — weighted formula, written to `process_health_scores` table |
| "automated PDF reports" | `etl/generate_report.py` — zero manual steps, scheduled-task ready |
| "Power Automate flows for alerts" | `POST /api/alerts/route` endpoint with full audit trail in `routing_history` |
| "Power BI dashboards" | React dashboard with Recharts — health trend, throughput, anomaly breakdown |
| "60% manual reporting reduction" | Quantified in `manualReportingReductionPct` field returned by the API |
| "cross-functional visibility" | Exception queue shows which team owns each flagged record |

---

## Tech Stack

| Layer | Technology |
|---|---|
| ETL Pipeline | Python 3.11, psycopg2, Faker |
| PDF Generation | ReportLab |
| Database | PostgreSQL 16, Drizzle ORM |
| API Server | Node.js 24, Express 5, TypeScript 5.9 |
| API Contract | OpenAPI 3.1 (code-generated hooks via Orval) |
| Frontend | React 18, Vite, Tailwind CSS, Recharts |
| Validation | Zod |

---

## License

MIT
