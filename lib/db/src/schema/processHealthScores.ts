import { pgTable, serial, text, real, integer, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const processHealthScoresTable = pgTable("process_health_scores", {
  id: serial("id").primaryKey(),
  scoreDate: text("score_date").notNull().unique(),
  healthScore: real("health_score").notNull(),
  totalRecords: integer("total_records").notNull().default(0),
  flaggedRecords: integer("flagged_records").notNull().default(0),
  anomalyRate: real("anomaly_rate").notNull().default(0),
  complianceRate: real("compliance_rate").notNull().default(0),
  avgCycleTimeMs: real("avg_cycle_time_ms"),
  pdfReportPath: text("pdf_report_path"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertProcessHealthScoreSchema = createInsertSchema(processHealthScoresTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertProcessHealthScore = z.infer<typeof insertProcessHealthScoreSchema>;
export type ProcessHealthScore = typeof processHealthScoresTable.$inferSelect;
