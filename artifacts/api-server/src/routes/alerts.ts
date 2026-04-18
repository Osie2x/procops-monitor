import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import {
  teamAlertsTable,
  routingHistoryTable,
  productionRecordsTable,
} from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { RouteAlertBody, RouteAlertResponse } from "@workspace/api-zod";
import { routeAnomalyToTeam } from "../lib/routing";

const router: IRouter = Router();

router.post("/alerts/route", async (req, res): Promise<void> => {
  const parsed = RouteAlertBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { productionRecordId } = parsed.data;

  // Fetch authoritative record values from DB — routing uses DB state, not caller payload
  const [record] = await db
    .select({
      id: productionRecordsTable.id,
      isFlagged: productionRecordsTable.isFlagged,
      partNumber: productionRecordsTable.partNumber,
      anomalyType: productionRecordsTable.anomalyType,
      anomalyScore: productionRecordsTable.anomalyScore,
      defectCode: productionRecordsTable.defectCode,
    })
    .from(productionRecordsTable)
    .where(eq(productionRecordsTable.id, productionRecordId))
    .limit(1);

  if (!record) {
    res.status(404).json({ error: `Production record ${productionRecordId} not found` });
    return;
  }

  if (!record.isFlagged) {
    res.status(422).json({
      error: `Production record ${productionRecordId} is not flagged — only flagged records can be routed`,
    });
    return;
  }

  const decision = routeAnomalyToTeam({
    anomalyType: record.anomalyType,
    anomalyScore: record.anomalyScore,
    defectCode: record.defectCode,
    partNumber: record.partNumber,
  });

  type RoutedTeamType = "QC" | "Mechanical" | "Electrical" | "Process Engineering" | "none";

  await db.transaction(async (tx) => {
    // Close any existing open alerts for this record before creating the new routing
    await tx
      .update(teamAlertsTable)
      .set({ acknowledged: true, acknowledgedAt: new Date() })
      .where(
        and(
          eq(teamAlertsTable.productionRecordId, productionRecordId),
          eq(teamAlertsTable.acknowledged, false)
        )
      );

    // Update the production record's routed team to reflect the new decision
    await tx
      .update(productionRecordsTable)
      .set({ routedTeam: decision.team as RoutedTeamType })
      .where(eq(productionRecordsTable.id, productionRecordId));

    // Insert the new active alert
    const [alert] = await tx
      .insert(teamAlertsTable)
      .values({
        productionRecordId,
        team: decision.team,
        alertType: record.anomalyType,
        severity: decision.severity,
        message: decision.reason,
        acknowledged: false,
      })
      .returning();

    // Append audit trail entry
    await tx.insert(routingHistoryTable).values({
      productionRecordId,
      routedTeam: decision.team,
      routingReason: decision.reason,
      anomalyType: record.anomalyType,
      anomalyScore: record.anomalyScore,
    });

    req.log.info(
      { team: decision.team, severity: decision.severity, partNumber: record.partNumber },
      "Alert routed"
    );

    res.json(
      RouteAlertResponse.parse({
        routedTeam: decision.team,
        routingReason: decision.reason,
        severity: decision.severity,
        alertId: alert.id,
      })
    );
  });
});

export default router;
