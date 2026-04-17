export type RoutingTeam = "QC" | "Mechanical" | "Electrical" | "Process Engineering";
export type AlertSeverity = "critical" | "high" | "medium" | "low";

interface RoutingDecision {
  team: RoutingTeam;
  reason: string;
  severity: AlertSeverity;
}

/**
 * Intelligent routing engine — determines which engineering team should handle
 * a flagged production record based on anomaly type, score, and defect code.
 */
export function routeAnomalyToTeam(params: {
  anomalyType: string;
  anomalyScore: number;
  defectCode: string | null;
  partNumber: string;
}): RoutingDecision {
  const { anomalyType, anomalyScore, defectCode, partNumber } = params;

  const severity: AlertSeverity =
    anomalyScore >= 0.9
      ? "critical"
      : anomalyScore >= 0.75
        ? "high"
        : anomalyScore >= 0.5
          ? "medium"
          : "low";

  if (anomalyType === "tolerance_breach") {
    if (defectCode?.startsWith("E") || partNumber.startsWith("EL-")) {
      return {
        team: "Electrical",
        reason: `Tolerance breach on electrical component — defect code ${defectCode ?? "N/A"}, anomaly score ${anomalyScore.toFixed(3)}`,
        severity,
      };
    }
    return {
      team: "Mechanical",
      reason: `Out-of-tolerance dimensional measurement — anomaly score ${anomalyScore.toFixed(3)}, part ${partNumber}`,
      severity,
    };
  }

  if (anomalyType === "out_of_range") {
    return {
      team: "Process Engineering",
      reason: `Sensor reading outside nominal operating range — score ${anomalyScore.toFixed(3)}, requires process parameter review`,
      severity,
    };
  }

  if (anomalyType === "missing_field" || anomalyType === "invalid_part_number") {
    return {
      team: "QC",
      reason: `Data quality issue — ${anomalyType.replace("_", " ")} detected, requires QC record audit`,
      severity,
    };
  }

  if (anomalyType === "duplicate_id") {
    return {
      team: "QC",
      reason: `Duplicate record ID detected — possible data integrity issue in batch, flagged for QC audit`,
      severity,
    };
  }

  if (defectCode?.startsWith("M")) {
    return {
      team: "Mechanical",
      reason: `Mechanical defect code ${defectCode} — anomaly score ${anomalyScore.toFixed(3)}`,
      severity,
    };
  }

  return {
    team: "Process Engineering",
    reason: `General anomaly requiring process review — score ${anomalyScore.toFixed(3)}`,
    severity,
  };
}

export function getSeverityForScore(score: number): AlertSeverity {
  if (score >= 0.9) return "critical";
  if (score >= 0.75) return "high";
  if (score >= 0.5) return "medium";
  return "low";
}
