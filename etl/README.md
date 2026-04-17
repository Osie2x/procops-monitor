# ETL Pipeline & Report Generator

This directory contains the Python-based ETL pipeline and PDF report generator.

## Scripts

### `pipeline.py` — Batch ETL Pipeline

Generates and processes a daily batch of manufacturing production records.

```bash
# Process today's records (default: 1000 records)
python etl/pipeline.py

# Process a specific date with 5000 records
python etl/pipeline.py --date 2025-01-15 --records 5000

# Run validation only without writing to the DB
python etl/pipeline.py --dry-run --verbose
```

**What it does:**
1. Generates realistic production records (part numbers, measured values, cycle times)
2. Applies 6 validation rules: required fields, part number format, operating range,
   tolerance bounds, duplicate ID detection, cycle time bounds
3. Computes a composite anomaly score (0.0–1.0) for each record
4. Routes flagged records to the correct engineering team (QC, Mechanical, Electrical,
   Process Engineering) based on anomaly type and defect code
5. Computes a process health score (0–100) for the day
6. Writes all results to PostgreSQL

### `generate_report.py` — PDF Report Generator

Queries the database for a given day's metrics and produces a formatted PDF report.

```bash
# Generate today's report
python etl/generate_report.py

# Generate report for a specific date
python etl/generate_report.py --date 2025-01-15 --output-dir reports/
```

The PDF includes:
- Executive KPI summary (health score, throughput, anomaly rate, compliance rate)
- Anomaly breakdown by type
- Exception routing by team
- Top 10 flagged records by anomaly score

Reports are saved to `reports/daily_health_report_YYYY-MM-DD.pdf`.

## Setup

```bash
pip install -r requirements.txt
cp .env.example .env
# Edit .env with your DATABASE_URL
```
