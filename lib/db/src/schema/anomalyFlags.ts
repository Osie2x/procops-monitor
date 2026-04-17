import { pgTable, serial, integer, text, real, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const anomalyFlagsTable = pgTable("anomaly_flags", {
  id: serial("id").primaryKey(),
  productionRecordId: integer("production_record_id").notNull(),
  flagDate: text("flag_date").notNull(),
  anomalyType: text("anomaly_type").notNull(),
  anomalyScore: real("anomaly_score").notNull(),
  description: text("description").notNull(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertAnomalyFlagSchema = createInsertSchema(anomalyFlagsTable).omit({ id: true, createdAt: true });
export type InsertAnomalyFlag = z.infer<typeof insertAnomalyFlagSchema>;
export type AnomalyFlag = typeof anomalyFlagsTable.$inferSelect;
