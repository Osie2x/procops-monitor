import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { teamAlertsTable, routingHistoryTable } from "@workspace/db";
import { RouteAlertBody, RouteAlertResponse } from "@workspace/api-zod";
import { routeAnomalyToTeam } from "../lib/routing";

const router: IRouter = Router();

router.post("/alerts/route", async (req, res): Promise<void> => {
  const parsed = RouteAlertBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { productionRecordId, partNumber, anomalyType, anomalyScore, defectCode } =
    parsed.data;

  const decision = routeAnomalyToTeam({
    anomalyType,
    anomalyScore,
    defectCode,
    partNumber,
  });

  const [alert] = await db
    .insert(teamAlertsTable)
    .values({
      productionRecordId,
      team: decision.team,
      alertType: anomalyType,
      severity: decision.severity,
      message: decision.reason,
      acknowledged: false,
    })
    .returning();

  await db.insert(routingHistoryTable).values({
    productionRecordId,
    routedTeam: decision.team,
    routingReason: decision.reason,
    anomalyType,
    anomalyScore,
  });

  req.log.info(
    { team: decision.team, severity: decision.severity, partNumber },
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

export default router;
