import { db } from "@workspace/db";
import {
  productionRecordsTable,
  processHealthScoresTable,
  anomalyFlagsTable,
  teamAlertsTable,
  routingHistoryTable,
} from "@workspace/db";
import { sql, gte } from "drizzle-orm";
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

    const recordsPerDay = 100;
    const flaggedIndices = new Set<number>();
    const targetFlagged = Math.round(recordsPerDay * baseAnomalyRate);
    while (flaggedIndices.size < Math.min(targetFlagged, 40)) {
      flaggedIndices.add(Math.floor(rand() * recordsPerDay));
    }
    const flaggedCount = flaggedIndices.size;

    // Build all record payloads first so we can batch-insert them
    const recordPayloads: (typeof productionRecordsTable.$inferInsert)[] = [];
    const perRecordMeta: {
      isFlagged: boolean;
      anomalyType: string;
      anomalyScore: number;
      defectCode: string | null;
      partNumber: string;
    }[] = [];

    for (let i = 0; i < recordsPerDay; i++) {
      const isFlagged = flaggedIndices.has(i);
      const anomalyType = isFlagged
        ? ANOMALY_TYPES[Math.floor(rand() * ANOMALY_TYPES.length)]!
        : "none";
      const anomalyScore = isFlagged
        ? parseFloat((0.5 + rand() * 0.5).toFixed(4))
        : parseFloat((rand() * 0.15).toFixed(4));
      const nominal = 25 + rand() * 50;
      const tolerance = 0.5 + rand() * 1.5;
      const partPrefix = PART_PREFIXES[Math.floor(rand() * PART_PREFIXES.length)]!;
      const partNumber = `${partPrefix}${1000 + Math.floor(rand() * 9000)}`;
      const defectCode = isFlagged
        ? (DEFECT_CODES[Math.floor(rand() * DEFECT_CODES.length)] ?? null)
        : null;

      let routedTeam: RoutedTeamType = "none";
      if (isFlagged) {
        const decision = routeAnomalyToTeam({ anomalyType, anomalyScore, defectCode, partNumber });
        routedTeam = decision.team as RoutedTeamType;
      }

      recordPayloads.push({
        batchDate: dateStr,
        partNumber,
        lineId: LINE_IDS[Math.floor(rand() * LINE_IDS.length)]!,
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
        routedTeam,
      });
      perRecordMeta.push({ isFlagged, anomalyType, anomalyScore, defectCode, partNumber });
    }

    // Wrap each day's inserts in a transaction so a partial failure never leaves
    // process_health_scores written but child-table data missing.
    await db.transaction(async (tx) => {
      await tx.insert(processHealthScoresTable).values({
        scoreDate: dateStr,
        healthScore: parseFloat(healthScore.toFixed(2)),
        totalRecords: recordsPerDay,
        flaggedRecords: flaggedCount,
        anomalyRate: parseFloat((flaggedCount / recordsPerDay).toFixed(4)),
        complianceRate: parseFloat(complianceRate.toFixed(4)),
        avgCycleTimeMs: 2200 + Math.floor(rand() * 800),
      });

      const insertedRecords = await tx
        .insert(productionRecordsTable)
        .values(recordPayloads)
        .returning({ id: productionRecordsTable.id });

      const anomalyFlagPayloads: (typeof anomalyFlagsTable.$inferInsert)[] = [];
      const teamAlertPayloads: (typeof teamAlertsTable.$inferInsert)[] = [];
      const routingHistoryPayloads: (typeof routingHistoryTable.$inferInsert)[] = [];

      for (let i = 0; i < insertedRecords.length; i++) {
        const meta = perRecordMeta[i]!;
        const record = insertedRecords[i]!;
        if (!meta.isFlagged) continue;

        const decision = routeAnomalyToTeam({
          anomalyType: meta.anomalyType,
          anomalyScore: meta.anomalyScore,
          defectCode: meta.defectCode,
          partNumber: meta.partNumber,
        });

        anomalyFlagPayloads.push({
          productionRecordId: record.id,
          flagDate: dateStr,
          anomalyType: meta.anomalyType,
          anomalyScore: meta.anomalyScore,
          description: decision.reason,
        });

        teamAlertPayloads.push({
          productionRecordId: record.id,
          team: decision.team,
          alertType: meta.anomalyType,
          severity: decision.severity,
          message: decision.reason,
          acknowledged: daysAgo > 2,
        });

        routingHistoryPayloads.push({
          productionRecordId: record.id,
          routedTeam: decision.team,
          routingReason: decision.reason,
          anomalyType: meta.anomalyType,
          anomalyScore: meta.anomalyScore,
        });
      }

      if (anomalyFlagPayloads.length > 0) {
        await tx.insert(anomalyFlagsTable).values(anomalyFlagPayloads);
        await tx.insert(teamAlertsTable).values(teamAlertPayloads);
        await tx.insert(routingHistoryTable).values(routingHistoryPayloads);
      }
    });
  }

  logger.info("Historical data seeding complete");
}

export async function getDbStats(): Promise<void> {
  const [{ count }] = await db.select({ count: sql<number>`count(*)` }).from(processHealthScoresTable);
  logger.info({ healthScoreDays: count }, "Database stats");
}
