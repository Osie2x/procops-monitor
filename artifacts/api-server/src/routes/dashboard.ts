import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import {
  productionRecordsTable,
  processHealthScoresTable,
  anomalyFlagsTable,
  teamAlertsTable,
} from "@workspace/db";
import { sql, desc, eq, and, gte } from "drizzle-orm";
import {
  GetDashboardSummaryResponse,
  GetHealthTrendResponse,
  GetAnomalySummaryResponse,
  GetExceptionQueueResponse,
  GetThroughputResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

function getThirtyDaysAgo(): string {
  const d = new Date();
  d.setDate(d.getDate() - 30);
  return d.toISOString().split("T")[0];
}

function todayStr(): string {
  return new Date().toISOString().split("T")[0];
}

router.get("/dashboard/summary", async (req, res): Promise<void> => {
  try {
    const today = todayStr();
    const [healthRow] = await db
      .select()
      .from(processHealthScoresTable)
      .where(eq(processHealthScoresTable.scoreDate, today))
      .limit(1);

    if (!healthRow) {
      const [latest] = await db
        .select()
        .from(processHealthScoresTable)
        .orderBy(desc(processHealthScoresTable.scoreDate))
        .limit(1);

      if (!latest) {
        res.json(
          GetDashboardSummaryResponse.parse({
            scoreDate: today,
            healthScore: 0,
            totalRecords: 0,
            flaggedRecords: 0,
            anomalyRate: 0,
            complianceRate: 0,
            avgCycleTimeMs: null,
            manualReportingReductionPct: 60,
          })
        );
        return;
      }

      res.json(
        GetDashboardSummaryResponse.parse({
          ...latest,
          manualReportingReductionPct: 60,
        })
      );
      return;
    }

    res.json(
      GetDashboardSummaryResponse.parse({
        ...healthRow,
        manualReportingReductionPct: 60,
      })
    );
  } catch (err) {
    req.log.error({ err }, "Error fetching dashboard summary");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/dashboard/health-trend", async (req, res): Promise<void> => {
  try {
    const thirtyDaysAgo = getThirtyDaysAgo();
    const rows = await db
      .select()
      .from(processHealthScoresTable)
      .where(gte(processHealthScoresTable.scoreDate, thirtyDaysAgo))
      .orderBy(processHealthScoresTable.scoreDate);

    res.json(GetHealthTrendResponse.parse(rows));
  } catch (err) {
    req.log.error({ err }, "Error fetching health trend");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/dashboard/anomalies", async (req, res): Promise<void> => {
  try {
    const thirtyDaysAgo = getThirtyDaysAgo();

    const byTypeRows = await db
      .select({
        anomalyType: anomalyFlagsTable.anomalyType,
        count: sql<number>`cast(count(*) as integer)`,
      })
      .from(anomalyFlagsTable)
      .where(gte(anomalyFlagsTable.flagDate, thirtyDaysAgo))
      .groupBy(anomalyFlagsTable.anomalyType)
      .orderBy(desc(sql`count(*)`));

    const byTeamRows = await db
      .select({
        team: teamAlertsTable.team,
        count: sql<number>`cast(count(*) as integer)`,
        openAlerts: sql<number>`cast(count(*) filter (where not ${teamAlertsTable.acknowledged}) as integer)`,
      })
      .from(teamAlertsTable)
      .innerJoin(productionRecordsTable, eq(teamAlertsTable.productionRecordId, productionRecordsTable.id))
      .where(gte(productionRecordsTable.batchDate, thirtyDaysAgo))
      .groupBy(teamAlertsTable.team)
      .orderBy(desc(sql`count(*)`));

    const [totalFlaggedRow] = await db
      .select({ count: sql<number>`cast(count(*) as integer)` })
      .from(anomalyFlagsTable)
      .where(gte(anomalyFlagsTable.flagDate, thirtyDaysAgo));

    const [totalResolvedRow] = await db
      .select({ count: sql<number>`cast(count(*) as integer)` })
      .from(anomalyFlagsTable)
      .where(
        and(
          gte(anomalyFlagsTable.flagDate, thirtyDaysAgo),
          sql`${anomalyFlagsTable.resolvedAt} is not null`
        )
      );

    res.json(
      GetAnomalySummaryResponse.parse({
        byType: byTypeRows,
        byTeam: byTeamRows,
        totalFlagged: totalFlaggedRow?.count ?? 0,
        totalResolved: totalResolvedRow?.count ?? 0,
      })
    );
  } catch (err) {
    req.log.error({ err }, "Error fetching anomaly summary");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/dashboard/exceptions", async (req, res): Promise<void> => {
  try {
    const thirtyDaysAgo = getThirtyDaysAgo();

    // Use DISTINCT ON to return one row per production record (latest active alert only).
    // This prevents duplicate exception rows after a re-route operation.
    const rows = await db.execute(sql`
      SELECT DISTINCT ON (pr.id)
        pr.id,
        pr.part_number   AS "partNumber",
        pr.line_id       AS "lineId",
        pr.anomaly_type  AS "anomalyType",
        pr.anomaly_score AS "anomalyScore",
        pr.routed_team   AS "routedTeam",
        pr.batch_date    AS "batchDate",
        pr.defect_code   AS "defectCode",
        ta.severity
      FROM production_records pr
      INNER JOIN team_alerts ta
        ON ta.production_record_id = pr.id
       AND ta.acknowledged = false
      WHERE
        pr.is_flagged = true
        AND pr.batch_date >= ${thirtyDaysAgo}
      ORDER BY pr.id, ta.created_at DESC
      LIMIT 100
    `);

    res.json(GetExceptionQueueResponse.parse(rows.rows));
  } catch (err) {
    req.log.error({ err }, "Error fetching exception queue");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/dashboard/throughput", async (req, res): Promise<void> => {
  try {
    const thirtyDaysAgo = getThirtyDaysAgo();

    const rows = await db
      .select({
        batchDate: processHealthScoresTable.scoreDate,
        totalRecords: processHealthScoresTable.totalRecords,
        flaggedRecords: processHealthScoresTable.flaggedRecords,
        passRate: processHealthScoresTable.complianceRate,
      })
      .from(processHealthScoresTable)
      .where(gte(processHealthScoresTable.scoreDate, thirtyDaysAgo))
      .orderBy(processHealthScoresTable.scoreDate);

    res.json(GetThroughputResponse.parse(rows));
  } catch (err) {
    req.log.error({ err }, "Error fetching throughput");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
