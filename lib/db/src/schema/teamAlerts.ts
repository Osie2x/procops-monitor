import { pgTable, serial, integer, text, boolean, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const teamAlertsTable = pgTable("team_alerts", {
  id: serial("id").primaryKey(),
  productionRecordId: integer("production_record_id").notNull(),
  team: text("team").notNull(),
  alertType: text("alert_type").notNull(),
  severity: text("severity").notNull(),
  message: text("message").notNull(),
  acknowledged: boolean("acknowledged").notNull().default(false),
  acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertTeamAlertSchema = createInsertSchema(teamAlertsTable).omit({ id: true, createdAt: true });
export type InsertTeamAlert = z.infer<typeof insertTeamAlertSchema>;
export type TeamAlert = typeof teamAlertsTable.$inferSelect;
