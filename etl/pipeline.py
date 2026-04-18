#!/usr/bin/env python3
"""
Intelligent Business Process Automation Pipeline
=================================================
Processes daily manufacturing production records through a multi-stage ETL workflow:
  1. Record generation (simulates 50,000+ daily records from production lines)
  2. Validation engine (5+ business rules)
  3. Anomaly scoring (composite score 0.0-1.0)
  4. Exception routing (intelligent team assignment)
  5. Health score computation
  6. Database persistence

Usage:
    python etl/pipeline.py [--date YYYY-MM-DD] [--records N] [--verbose]

Environment:
    DATABASE_URL  PostgreSQL connection string
"""

import argparse
import os
import sys
import time
import random
import hashlib
import logging
from datetime import datetime, date, timedelta
from dataclasses import dataclass, field
from typing import Optional
from enum import Enum

import psycopg2
from psycopg2.extras import execute_values
from faker import Faker
from dotenv import load_dotenv

load_dotenv()

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)],
)
log = logging.getLogger(__name__)

fake = Faker()
random.seed(42)

ANOMALY_THRESHOLD = 0.45          # Records above this score are flagged
DEFAULT_RECORDS_PER_RUN = 1000    # Simulates a daily batch (scaled from 50k)
BATCH_SIZE = 250                   # DB insert batch size for performance

VALID_PART_PREFIXES = ("MC-", "EL-", "HY-", "PR-", "AS-", "QC-")
LINES = ["LINE-A1", "LINE-A2", "LINE-B1", "LINE-B2", "LINE-C1"]

# Nominal operating ranges for each production line
LINE_NOMINAL_RANGES = {
    "LINE-A1": (20.0, 30.0),
    "LINE-A2": (18.0, 28.0),
    "LINE-B1": (40.0, 60.0),
    "LINE-B2": (38.0, 58.0),
    "LINE-C1": (10.0, 20.0),
}

DEFECT_CODES = [None, None, None, "M001", "M002", "E001", "E002", "P001", "P002"]


# ---------------------------------------------------------------------------
# Data models
# ---------------------------------------------------------------------------

class AnomalyType(str, Enum):
    NONE = "none"
    TOLERANCE_BREACH = "tolerance_breach"
    MISSING_FIELD = "missing_field"
    OUT_OF_RANGE = "out_of_range"
    DUPLICATE_ID = "duplicate_id"
    INVALID_PART_NUMBER = "invalid_part_number"


class RoutingTeam(str, Enum):
    QC = "QC"
    MECHANICAL = "Mechanical"
    ELECTRICAL = "Electrical"
    PROCESS_ENGINEERING = "Process Engineering"
    NONE = "none"


@dataclass
class ProductionRecord:
    record_id: str
    batch_date: str
    part_number: str
    line_id: str
    operator_id: str
    measured_value: Optional[float]
    nominal_value: Optional[float]
    tolerance_upper: Optional[float]
    tolerance_lower: Optional[float]
    cycle_time_ms: Optional[int]
    defect_code: Optional[str]
    # Set during validation
    is_flagged: bool = False
    anomaly_score: float = 0.0
    anomaly_type: AnomalyType = AnomalyType.NONE
    passed_validation: bool = True
    routed_team: RoutingTeam = RoutingTeam.NONE
    validation_errors: list[str] = field(default_factory=list)


@dataclass
class ValidationResult:
    passed: bool
    anomaly_type: AnomalyType
    anomaly_score: float
    errors: list[str]


@dataclass
class PipelineStats:
    total_records: int = 0
    flagged_records: int = 0
    passed_validation: int = 0
    failed_validation: int = 0
    anomaly_counts: dict = field(default_factory=dict)
    team_routing_counts: dict = field(default_factory=dict)
    processing_time_ms: float = 0.0
    health_score: float = 0.0
    anomaly_rate: float = 0.0
    compliance_rate: float = 0.0
    avg_cycle_time_ms: float = 0.0


# ---------------------------------------------------------------------------
# Record generator
# ---------------------------------------------------------------------------

def generate_records(
    batch_date: str,
    count: int,
    seen_ids: set[str],
) -> list[ProductionRecord]:
    """
    Synthesise a realistic batch of manufacturing production records.
    Introduces controlled anomalies at ~8-15% rate to mirror real-world data.
    """
    records = []
    inject_anomaly_rate = random.uniform(0.08, 0.15)

    for i in range(count):
        line_id = random.choice(LINES)
        low, high = LINE_NOMINAL_RANGES[line_id]
        nominal = random.uniform(low, high)
        tolerance = random.uniform(0.3, 1.5)

        # ~8% chance of intentional anomaly injection
        inject_anomaly = random.random() < inject_anomaly_rate

        if inject_anomaly:
            anomaly_flavour = random.choice([
                "missing_field", "out_of_range", "tolerance_breach",
                "invalid_part_prefix", "bad_cycle_time",
            ])
        else:
            anomaly_flavour = None

        # Part number
        if anomaly_flavour == "invalid_part_prefix":
            part_number = f"XX-{random.randint(1000, 9999)}"
        else:
            prefix = random.choice(VALID_PART_PREFIXES)
            part_number = f"{prefix}{random.randint(1000, 9999)}"

        # Record ID — occasionally duplicate
        record_id = hashlib.md5(
            f"{batch_date}-{part_number}-{i}".encode()
        ).hexdigest()[:12].upper()
        if random.random() < 0.005 and seen_ids:  # 0.5% duplicate rate
            record_id = random.choice(list(seen_ids))

        # Measured value
        if anomaly_flavour == "missing_field":
            measured_value = None
        elif anomaly_flavour == "out_of_range":
            measured_value = nominal + random.uniform(5, 15) * random.choice([-1, 1])
        elif anomaly_flavour == "tolerance_breach":
            measured_value = nominal + tolerance * random.uniform(1.2, 3.0) * random.choice([-1, 1])
        else:
            measured_value = nominal + random.uniform(-tolerance * 0.8, tolerance * 0.8)

        # Cycle time
        if anomaly_flavour == "bad_cycle_time":
            cycle_time_ms = random.choice([random.randint(10, 100), random.randint(8000, 15000)])
        else:
            cycle_time_ms = random.randint(1500, 3500)

        seen_ids.add(record_id)

        records.append(ProductionRecord(
            record_id=record_id,
            batch_date=batch_date,
            part_number=part_number,
            line_id=line_id,
            operator_id=f"OP-{random.randint(100, 149)}",
            measured_value=measured_value,
            nominal_value=round(nominal, 3),
            tolerance_upper=round(nominal + tolerance, 3),
            tolerance_lower=round(nominal - tolerance, 3),
            cycle_time_ms=cycle_time_ms,
            defect_code=random.choice(DEFECT_CODES),
        ))

    return records


# ---------------------------------------------------------------------------
# Validation engine
# ---------------------------------------------------------------------------

def validate_record(record: ProductionRecord, seen_ids: set[str]) -> ValidationResult:
    """
    Apply 5+ business validation rules and compute a composite anomaly score.

    Rules:
      R1: Required fields must not be null
      R2: Part number must start with a valid prefix
      R3: Measured value must be within LINE operating range (3x tolerance band)
      R4: Measured value must not breach nominal tolerance bounds
      R5: Record ID must be unique within the batch
      R6: Cycle time must be within reasonable operating bounds (500ms - 6000ms)
    """
    errors = []
    scores = []
    anomaly_type = AnomalyType.NONE

    # R1 — Required field check
    required_fields = {
        "measured_value": record.measured_value,
        "nominal_value": record.nominal_value,
        "part_number": record.part_number,
        "line_id": record.line_id,
        "operator_id": record.operator_id,
    }
    missing = [k for k, v in required_fields.items() if v is None or v == ""]
    if missing:
        errors.append(f"R1 FAIL: Missing required fields: {', '.join(missing)}")
        scores.append(0.80)
        anomaly_type = AnomalyType.MISSING_FIELD

    # R2 — Part number format
    if record.part_number and not any(record.part_number.startswith(p) for p in VALID_PART_PREFIXES):
        errors.append(f"R2 FAIL: Invalid part number prefix '{record.part_number[:4]}'")
        scores.append(0.65)
        if anomaly_type == AnomalyType.NONE:
            anomaly_type = AnomalyType.INVALID_PART_NUMBER

    # R3 — Operating range check
    if record.measured_value is not None and record.line_id in LINE_NOMINAL_RANGES:
        low, high = LINE_NOMINAL_RANGES[record.line_id]
        expanded_low = low - (high - low) * 0.5
        expanded_high = high + (high - low) * 0.5
        if not (expanded_low <= record.measured_value <= expanded_high):
            deviation = min(
                abs(record.measured_value - expanded_low),
                abs(record.measured_value - expanded_high),
            )
            score = min(0.95, 0.55 + deviation / (high - low) * 0.3)
            errors.append(
                f"R3 FAIL: Value {record.measured_value:.3f} outside operating range "
                f"[{expanded_low:.1f}, {expanded_high:.1f}] for {record.line_id}"
            )
            scores.append(score)
            if anomaly_type == AnomalyType.NONE:
                anomaly_type = AnomalyType.OUT_OF_RANGE

    # R4 — Tolerance breach check
    if (
        record.measured_value is not None
        and record.tolerance_upper is not None
        and record.tolerance_lower is not None
    ):
        if not (record.tolerance_lower <= record.measured_value <= record.tolerance_upper):
            deviation = max(
                record.measured_value - record.tolerance_upper,
                record.tolerance_lower - record.measured_value,
            )
            tolerance_band = record.tolerance_upper - record.tolerance_lower
            score = min(0.95, 0.5 + (deviation / tolerance_band) * 0.4) if tolerance_band > 0 else 0.5
            errors.append(
                f"R4 FAIL: Measured {record.measured_value:.3f} outside tolerance "
                f"[{record.tolerance_lower:.3f}, {record.tolerance_upper:.3f}]"
            )
            scores.append(score)
            if anomaly_type == AnomalyType.NONE:
                anomaly_type = AnomalyType.TOLERANCE_BREACH

    # R5 — Duplicate ID check
    if record.record_id in seen_ids:
        errors.append(f"R5 FAIL: Duplicate record ID '{record.record_id}'")
        scores.append(0.70)
        if anomaly_type == AnomalyType.NONE:
            anomaly_type = AnomalyType.DUPLICATE_ID

    # R6 — Cycle time bounds
    if record.cycle_time_ms is not None:
        if not (500 <= record.cycle_time_ms <= 6000):
            score = 0.6 if record.cycle_time_ms < 500 else 0.55
            errors.append(
                f"R6 FAIL: Cycle time {record.cycle_time_ms}ms outside bounds [500, 6000]"
            )
            scores.append(score)
            if anomaly_type == AnomalyType.NONE:
                anomaly_type = AnomalyType.OUT_OF_RANGE

    # Composite anomaly score — worst-case with damping for multiple violations
    composite_score = 0.0
    if scores:
        composite_score = max(scores) * 0.7 + (sum(scores) / len(scores)) * 0.3
        composite_score = min(0.99, composite_score)
    else:
        # Small residual noise on clean records
        composite_score = random.uniform(0.0, 0.10)

    passed = len(errors) == 0

    return ValidationResult(
        passed=passed,
        anomaly_type=anomaly_type,
        anomaly_score=round(composite_score, 4),
        errors=errors,
    )


# ---------------------------------------------------------------------------
# Routing engine
# ---------------------------------------------------------------------------

def route_to_team(record: ProductionRecord) -> RoutingTeam:
    """
    Route flagged records to the appropriate engineering team based on
    anomaly type, defect code, and part number prefix.
    """
    if not record.is_flagged:
        return RoutingTeam.NONE

    if record.anomaly_type == AnomalyType.TOLERANCE_BREACH:
        if (record.defect_code and record.defect_code.startswith("E")) or \
           record.part_number.startswith("EL-"):
            return RoutingTeam.ELECTRICAL
        return RoutingTeam.MECHANICAL

    if record.anomaly_type == AnomalyType.OUT_OF_RANGE:
        return RoutingTeam.PROCESS_ENGINEERING

    if record.anomaly_type in (AnomalyType.MISSING_FIELD, AnomalyType.DUPLICATE_ID,
                                AnomalyType.INVALID_PART_NUMBER):
        return RoutingTeam.QC

    if record.defect_code:
        if record.defect_code.startswith("M"):
            return RoutingTeam.MECHANICAL
        if record.defect_code.startswith("E"):
            return RoutingTeam.ELECTRICAL
        if record.defect_code.startswith("P"):
            return RoutingTeam.PROCESS_ENGINEERING

    return RoutingTeam.PROCESS_ENGINEERING


# ---------------------------------------------------------------------------
# Health score computation
# ---------------------------------------------------------------------------

def compute_health_score(stats: PipelineStats) -> float:
    """
    Compute a 0-100 process health score using a weighted formula:
      - Compliance rate (40% weight)
      - Anomaly rate penalty (40% weight)
      - Cycle time normalcy (20% weight)

    Score interpretation:
      >= 85  → Healthy (green)
      65-84  → Warning (yellow)
      < 65   → Critical (red)
    """
    compliance_component = stats.compliance_rate * 40
    anomaly_penalty = min(40, stats.anomaly_rate * 400)
    anomaly_component = 40 - anomaly_penalty
    cycle_component = 20.0  # baseline — degraded if avg cycle time abnormal

    if stats.avg_cycle_time_ms > 0:
        if stats.avg_cycle_time_ms < 1200 or stats.avg_cycle_time_ms > 4500:
            cycle_component = 10.0
        elif stats.avg_cycle_time_ms < 1500 or stats.avg_cycle_time_ms > 4000:
            cycle_component = 15.0

    raw_score = compliance_component + anomaly_component + cycle_component
    return round(max(0.0, min(100.0, raw_score)), 2)


# ---------------------------------------------------------------------------
# Database persistence
# ---------------------------------------------------------------------------

def get_connection():
    db_url = os.environ.get("DATABASE_URL")
    if not db_url:
        raise EnvironmentError(
            "DATABASE_URL environment variable not set. "
            "Copy .env.example to .env and fill in your database credentials."
        )
    return psycopg2.connect(db_url)


def persist_results(
    conn,
    records: list[ProductionRecord],
    stats: PipelineStats,
    batch_date: str,
    verbose: bool = False,
) -> None:
    """Write validated records, health scores, anomaly flags, and routing history."""
    cur = conn.cursor()

    # Upsert process_health_scores
    cur.execute(
        """
        INSERT INTO process_health_scores
            (score_date, health_score, total_records, flagged_records,
             anomaly_rate, compliance_rate, avg_cycle_time_ms)
        VALUES (%s, %s, %s, %s, %s, %s, %s)
        ON CONFLICT (score_date) DO UPDATE SET
            health_score      = EXCLUDED.health_score,
            total_records     = EXCLUDED.total_records,
            flagged_records   = EXCLUDED.flagged_records,
            anomaly_rate      = EXCLUDED.anomaly_rate,
            compliance_rate   = EXCLUDED.compliance_rate,
            avg_cycle_time_ms = EXCLUDED.avg_cycle_time_ms,
            updated_at        = NOW()
        """,
        (
            batch_date,
            stats.health_score,
            stats.total_records,
            stats.flagged_records,
            round(stats.anomaly_rate, 4),
            round(stats.compliance_rate, 4),
            int(stats.avg_cycle_time_ms) if stats.avg_cycle_time_ms else None,
        ),
    )

    # Batch insert production_records
    record_tuples = [
        (
            r.batch_date,
            r.part_number,
            r.line_id,
            r.operator_id,
            r.measured_value,
            r.nominal_value,
            r.tolerance_upper,
            r.tolerance_lower,
            r.cycle_time_ms,
            r.defect_code,
            r.is_flagged,
            r.anomaly_score,
            r.anomaly_type.value,
            r.routed_team.value,
            r.passed_validation,
        )
        for r in records
    ]

    inserted = execute_values(
        cur,
        """
        INSERT INTO production_records
            (batch_date, part_number, line_id, operator_id, measured_value,
             nominal_value, tolerance_upper, tolerance_lower, cycle_time_ms,
             defect_code, is_flagged, anomaly_score, anomaly_type, routed_team,
             passed_validation)
        VALUES %s
        RETURNING id, part_number, is_flagged
        """,
        record_tuples,
        fetch=True,
    )

    # Map part_number → inserted id for flagged records
    # (simplified: match by order)
    record_id_map = {}
    for db_row, rec in zip(inserted, records):
        rec_db_id = db_row[0]
        record_id_map[id(rec)] = rec_db_id

    # Insert anomaly_flags and routing_history for flagged records
    flag_tuples = []
    routing_tuples = []
    alert_tuples = []

    for rec in records:
        if not rec.is_flagged:
            continue
        db_id = record_id_map.get(id(rec))
        if db_id is None:
            continue

        description = "; ".join(rec.validation_errors) or "Anomaly detected"

        flag_tuples.append((db_id, rec.batch_date, rec.anomaly_type.value,
                            rec.anomaly_score, description))
        routing_tuples.append((db_id, rec.routed_team.value,
                               description, rec.anomaly_type.value, rec.anomaly_score))

        severity = (
            "critical" if rec.anomaly_score >= 0.9
            else "high" if rec.anomaly_score >= 0.75
            else "medium" if rec.anomaly_score >= 0.5
            else "low"
        )
        alert_tuples.append((db_id, rec.routed_team.value, rec.anomaly_type.value,
                             severity, description))

    if flag_tuples:
        execute_values(
            cur,
            """
            INSERT INTO anomaly_flags
                (production_record_id, flag_date, anomaly_type, anomaly_score, description)
            VALUES %s
            """,
            flag_tuples,
        )

    if routing_tuples:
        execute_values(
            cur,
            """
            INSERT INTO routing_history
                (production_record_id, routed_team, routing_reason, anomaly_type, anomaly_score)
            VALUES %s
            """,
            routing_tuples,
        )

    if alert_tuples:
        execute_values(
            cur,
            """
            INSERT INTO team_alerts
                (production_record_id, team, alert_type, severity, message, acknowledged)
            VALUES %s
            """,
            [(t[0], t[1], t[2], t[3], t[4], False) for t in alert_tuples],
        )

    conn.commit()
    cur.close()

    if verbose:
        log.info(
            "Persisted %d records, %d anomaly flags, %d routing entries",
            len(records),
            len(flag_tuples),
            len(routing_tuples),
        )


# ---------------------------------------------------------------------------
# Pipeline orchestrator
# ---------------------------------------------------------------------------

def run_pipeline(
    batch_date: str,
    record_count: int = DEFAULT_RECORDS_PER_RUN,
    verbose: bool = False,
) -> tuple[list[ProductionRecord], PipelineStats]:
    """
    End-to-end ETL pipeline execution.
    Returns a PipelineStats summary after processing.
    """
    start_time = time.time()
    log.info("=" * 60)
    log.info("ProcOps ETL Pipeline — %s", batch_date)
    log.info("Processing %d records across %d production lines", record_count, len(LINES))
    log.info("=" * 60)

    # Stage 1: Generate records
    log.info("[1/4] Generating production records...")
    seen_ids: set[str] = set()
    records = generate_records(batch_date, record_count, seen_ids)
    log.info("  Generated %d records", len(records))

    # Stage 2: Validate each record
    log.info("[2/4] Running validation engine (6 rules)...")
    seen_ids_for_dedup: set[str] = set()
    for record in records:
        result = validate_record(record, seen_ids_for_dedup)
        record.passed_validation = result.passed
        record.anomaly_score = result.anomaly_score
        record.anomaly_type = result.anomaly_type
        record.validation_errors = result.errors
        record.is_flagged = result.anomaly_score > ANOMALY_THRESHOLD
        seen_ids_for_dedup.add(record.record_id)

        if verbose and result.errors:
            for err in result.errors:
                log.debug("  %s | %s", record.record_id, err)

    # Stage 3: Route flagged records
    log.info("[3/4] Routing flagged records to engineering teams...")
    for record in records:
        record.routed_team = route_to_team(record)

    # Stage 4: Compute stats
    flagged = [r for r in records if r.is_flagged]
    passed = [r for r in records if r.passed_validation]

    anomaly_counts: dict[str, int] = {}
    team_counts: dict[str, int] = {}
    total_cycle_ms = sum(r.cycle_time_ms for r in records if r.cycle_time_ms)
    cycle_count = sum(1 for r in records if r.cycle_time_ms)

    for r in flagged:
        anomaly_counts[r.anomaly_type.value] = anomaly_counts.get(r.anomaly_type.value, 0) + 1
        team_counts[r.routed_team.value] = team_counts.get(r.routed_team.value, 0) + 1

    stats = PipelineStats(
        total_records=len(records),
        flagged_records=len(flagged),
        passed_validation=len(passed),
        failed_validation=len(records) - len(passed),
        anomaly_counts=anomaly_counts,
        team_routing_counts=team_counts,
        anomaly_rate=round(len(flagged) / len(records), 4) if records else 0,
        compliance_rate=round(len(passed) / len(records), 4) if records else 0,
        avg_cycle_time_ms=round(total_cycle_ms / cycle_count, 1) if cycle_count > 0 else 0,
        processing_time_ms=round((time.time() - start_time) * 1000, 1),
    )
    stats.health_score = compute_health_score(stats)

    log.info("[4/4] Summary:")
    log.info("  Total records       : %d", stats.total_records)
    log.info("  Passed validation   : %d (%.1f%%)", stats.passed_validation,
             stats.compliance_rate * 100)
    log.info("  Flagged anomalies   : %d (%.1f%%)", stats.flagged_records,
             stats.anomaly_rate * 100)
    log.info("  Process health score: %.2f / 100", stats.health_score)
    log.info("  Avg cycle time      : %.0f ms", stats.avg_cycle_time_ms)
    log.info("  Anomaly breakdown   : %s", anomaly_counts)
    log.info("  Team routing        : %s", team_counts)
    log.info("  Processing time     : %.0f ms", stats.processing_time_ms)

    return records, stats


def main():
    parser = argparse.ArgumentParser(description="ProcOps ETL Pipeline")
    parser.add_argument("--date", default=date.today().isoformat(),
                        help="Batch date (YYYY-MM-DD), default: today")
    parser.add_argument("--records", type=int, default=DEFAULT_RECORDS_PER_RUN,
                        help=f"Number of records to process (default: {DEFAULT_RECORDS_PER_RUN})")
    parser.add_argument("--verbose", action="store_true",
                        help="Show per-record validation details")
    parser.add_argument("--dry-run", action="store_true",
                        help="Run validation without writing to database")
    args = parser.parse_args()

    records, stats = run_pipeline(
        batch_date=args.date,
        record_count=args.records,
        verbose=args.verbose,
    )

    if args.dry_run:
        log.info("Dry run — skipping database write")
        return

    log.info("Connecting to database...")
    conn = get_connection()
    try:
        persist_results(conn, records, stats, args.date, verbose=args.verbose)
        log.info("Successfully written to database")
    finally:
        conn.close()

    log.info("Pipeline complete.")


if __name__ == "__main__":
    main()
