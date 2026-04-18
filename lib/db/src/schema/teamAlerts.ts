import { pgTable, serial, integer, text, boolean, timestamp, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { productionRecordsTable } from "./productionRecords";

export const teamAlertsTable = pgTable(
  "team_alerts",
  {
    id: serial("id").primaryKey(),
    productionRecordId: integer("production_record_id")
      .notNull()
      .references(() => productionRecordsTable.id, { onDelete: "cascade" }),
    team: text("team").notNull(),
    alertType: text("alert_type").notNull(),
    severity: text("severity").notNull(),
    message: text("message").notNull(),
    acknowledged: boolean("acknowledged").notNull().default(false),
    acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("team_alerts_production_record_id_idx").on(table.productionRecordId),
    index("team_alerts_acknowledged_idx").on(table.acknowledged),
    index("team_alerts_team_idx").on(table.team),
  ]
);

export const insertTeamAlertSchema = createInsertSchema(teamAlertsTable).omit({ id: true, createdAt: true });
export type InsertTeamAlert = z.infer<typeof insertTeamAlertSchema>;
export type TeamAlert = typeof teamAlertsTable.$inferSelect;
