import { db } from "@workspace/db";
import {
  productionRecordsTable,
  processHealthScoresTable,
  anomalyFlagsTable,
  teamAlertsTable,
  routingHistoryTable,
} from "@workspace/db";
import { sql, eq, gte } from "drizzle-orm";
import { routeAnomalyToTeam } from "./routing";
import { logger } from "./logger";

const ANOMALY_TYPES = [
  "tolerance_breach",
  "missing_field",
  "out_of_range",
  "duplicate_id",
  "invalid_part_number",
] as const;

const PART_PREFIXES = ["MC-", "EL-", "HY-", "PR-", "AS-"];
const LINE_IDS = ["LINE-A1", "LINE-A2", "LINE-B1", "LINE-B2", "LINE-C1"];
const DEFECT_CODES = ["M001", "M002", "E001", "E002", "P001", null, null, null];

function lcgRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = Math.imul(1664525, s) + 1013904223;
    s = s >>> 0;
    return s / 4294967296;
  };
}

function formatDate(d: Date): string {
  return d.toISOString().split("T")[0];
}

type RoutedTeamType = "QC" | "Mechanical" | "Electrical" | "Process Engineering" | "none";

export async function seedHistoricalData(): Promise<void> {
  const today = new Date();
  const thirtyDaysAgo = new Date(today);
  thirtyDaysAgo.setDate(today.getDate() - 29);
  const thirtyDaysAgoStr = formatDate(thirtyDaysAgo);

  // Fetch which dates in the last 30 days are already seeded
  const existing = await db
    .select({ scoreDate: processHealthScoresTable.scoreDate })
    .from(processHealthScoresTable)
    .where(gte(processHealthScoresTable.scoreDate, thirtyDaysAgoStr));

  const seededDates = new Set(existing.map((r) => r.scoreDate));

  const daysToSeed: number[] = [];
  for (let daysAgo = 29; daysAgo >= 0; daysAgo--) {
    const d = new Date(today);
    d.setDate(today.getDate() - daysAgo);
    if (!seededDates.has(formatDate(d))) {
      daysToSeed.push(daysAgo);
    }
  }

  if (daysToSeed.length === 0) {
    logger.info("All 30 days of historical data already seeded — skipping");
    return;
  }

  logger.info("Seeding %d days of missing historical production data...", daysToSeed.length);

  const rand = lcgRand(42);
  // Advance RNG to maintain deterministic data for any leading days already seeded.
  const firstDayIndex = 29 - (daysToSeed[0] ?? 29);
  for (let i = 0; i < firstDayIndex * 100 * 20; i++) rand();

  for (const daysAgo of daysToSeed) {
    const date = new Date(today);
    date.setDate(today.getDate() - daysAgo);
    const dateStr = formatDate(date);

    const baseAnomalyRate = 0.04 + rand() * 0.12;
    const complianceRate = Math.min(0.99, 1 - baseAnomalyRate + rand() * 0.02);
    const healthScore = Math.min(
      99,
      Math.max(40, 100 - baseAnomalyRate * 100 * 2 + rand() * 5 - 2.5)
    );

    // flaggedIndices tracks which of the 100 records per day are flagged.
    // totalRecords = 100 to stay consistent with the actual records inserted.
    const recordsPerDay = 100;
    const flaggedIndices = new Set<number>();
    const targetFlagged = Math.round(recordsPerDay * baseAnomalyRate);
    while (flaggedIndices.size < Math.min(targetFlagged, 40)) {
      flaggedIndices.add(Math.floor(rand() * recordsPerDay));
    }
    const flaggedCount = flaggedIndices.size;

    await db.insert(processHealthScoresTable).values({
      scoreDate: dateStr,
      healthScore: parseFloat(healthScore.toFixed(2)),
      totalRecords: recordsPerDay,
      flaggedRecords: flaggedCount,
      anomalyRate: parseFloat((flaggedCount / recordsPerDay).toFixed(4)),
      complianceRate: parseFloat(complianceRate.toFixed(4)),
      avgCycleTimeMs: 2200 + Math.floor(rand() * 800),
    });

    for (let i = 0; i < 100; i++) {
      const isFlagged = flaggedIndices.has(i);
      const anomalyType = isFlagged
        ? ANOMALY_TYPES[Math.floor(rand() * ANOMALY_TYPES.length)]
        : "none";
      const anomalyScore = isFlagged
        ? parseFloat((0.5 + rand() * 0.5).toFixed(4))
        : parseFloat((rand() * 0.15).toFixed(4));
      const nominal = 25 + rand() * 50;
      const tolerance = 0.5 + rand() * 1.5;
      const partPrefix = PART_PREFIXES[Math.floor(rand() * PART_PREFIXES.length)];
      const partNumber = `${partPrefix}${1000 + Math.floor(rand() * 9000)}`;
      const defectCode = isFlagged
        ? DEFECT_CODES[Math.floor(rand() * DEFECT_CODES.length)]
        : null;

      const [record] = await db
        .insert(productionRecordsTable)
        .values({
          batchDate: dateStr,
          partNumber,
          lineId: LINE_IDS[Math.floor(rand() * LINE_IDS.length)],
          operatorId: `OP-${100 + Math.floor(rand() * 50)}`,
          measuredValue: parseFloat((nominal + (rand() - 0.5) * tolerance * 3).toFixed(3)),
          nominalValue: parseFloat(nominal.toFixed(3)),
          toleranceUpper: parseFloat((nominal + tolerance).toFixed(3)),
          toleranceLower: parseFloat((nominal - tolerance).toFixed(3)),
          cycleTimeMs: 1800 + Math.floor(rand() * 1200),
          defectCode,
          isFlagged,
          anomalyScore,
          anomalyType,
          passedValidation: !isFlagged,
          routedTeam: "none" as RoutedTeamType,
        })
        .returning();

      if (isFlagged && record) {
        const decision = routeAnomalyToTeam({
          anomalyType,
          anomalyScore,
          defectCode,
          partNumber,
        });

        await db
          .update(productionRecordsTable)
          .set({ routedTeam: decision.team as RoutedTeamType })
          .where(eq(productionRecordsTable.id, record.id));

        await db.insert(anomalyFlagsTable).values({
          productionRecordId: record.id,
          flagDate: dateStr,
          anomalyType,
          anomalyScore,
          description: decision.reason,
        });

        await db.insert(teamAlertsTable).values({
          productionRecordId: record.id,
          team: decision.team,
          alertType: anomalyType,
          severity: decision.severity,
          message: decision.reason,
          acknowledged: daysAgo > 2,
        });

        await db.insert(routingHistoryTable).values({
          productionRecordId: record.id,
          routedTeam: decision.team,
          routingReason: decision.reason,
          anomalyType,
          anomalyScore,
        });
      }
    }
  }

  logger.info("Historical data seeding complete");
}

export async function getDbStats(): Promise<void> {
  const [{ count }] = await db.select({ count: sql<number>`count(*)` }).from(processHealthScoresTable);
  logger.info({ healthScoreDays: count }, "Database stats");
}
