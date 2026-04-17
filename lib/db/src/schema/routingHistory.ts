import { pgTable, serial, integer, text, real, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const routingHistoryTable = pgTable("routing_history", {
  id: serial("id").primaryKey(),
  productionRecordId: integer("production_record_id").notNull(),
  routedTeam: text("routed_team").notNull(),
  routingReason: text("routing_reason").notNull(),
  anomalyType: text("anomaly_type").notNull(),
  anomalyScore: real("anomaly_score").notNull(),
  routedAt: timestamp("routed_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertRoutingHistorySchema = createInsertSchema(routingHistoryTable).omit({ id: true, routedAt: true });
export type InsertRoutingHistory = z.infer<typeof insertRoutingHistorySchema>;
export type RoutingHistory = typeof routingHistoryTable.$inferSelect;
