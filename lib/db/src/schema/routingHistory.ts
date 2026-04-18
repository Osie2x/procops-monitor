import { pgTable, serial, integer, text, real, timestamp, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { productionRecordsTable } from "./productionRecords";

export const routingHistoryTable = pgTable(
  "routing_history",
  {
    id: serial("id").primaryKey(),
    productionRecordId: integer("production_record_id")
      .notNull()
      .references(() => productionRecordsTable.id, { onDelete: "cascade" }),
    routedTeam: text("routed_team").notNull(),
    routingReason: text("routing_reason").notNull(),
    anomalyType: text("anomaly_type").notNull(),
    anomalyScore: real("anomaly_score").notNull(),
    routedAt: timestamp("routed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("routing_history_production_record_id_idx").on(table.productionRecordId),
    index("routing_history_routed_team_idx").on(table.routedTeam),
  ]
);

export const insertRoutingHistorySchema = createInsertSchema(routingHistoryTable).omit({ id: true, routedAt: true });
export type InsertRoutingHistory = z.infer<typeof insertRoutingHistorySchema>;
export type RoutingHistory = typeof routingHistoryTable.$inferSelect;
