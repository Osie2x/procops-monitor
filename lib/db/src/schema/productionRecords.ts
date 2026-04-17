import {
  pgTable,
  serial,
  text,
  integer,
  real,
  boolean,
  timestamp,
  pgEnum,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const anomalyTypeEnum = pgEnum("anomaly_type", [
  "tolerance_breach",
  "missing_field",
  "out_of_range",
  "duplicate_id",
  "invalid_part_number",
  "none",
]);

export const teamEnum = pgEnum("routing_team", [
  "QC",
  "Mechanical",
  "Electrical",
  "Process Engineering",
  "none",
]);

export const productionRecordsTable = pgTable("production_records", {
  id: serial("id").primaryKey(),
  batchDate: text("batch_date").notNull(),
  partNumber: text("part_number").notNull(),
  lineId: text("line_id").notNull(),
  operatorId: text("operator_id").notNull(),
  measuredValue: real("measured_value"),
  nominalValue: real("nominal_value"),
  toleranceUpper: real("tolerance_upper"),
  toleranceLower: real("tolerance_lower"),
  cycleTimeMs: integer("cycle_time_ms"),
  defectCode: text("defect_code"),
  isFlagged: boolean("is_flagged").notNull().default(false),
  anomalyScore: real("anomaly_score").notNull().default(0),
  anomalyType: anomalyTypeEnum("anomaly_type").notNull().default("none"),
  routedTeam: teamEnum("routed_team").notNull().default("none"),
  passedValidation: boolean("passed_validation").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const insertProductionRecordSchema = createInsertSchema(
  productionRecordsTable
).omit({ id: true, createdAt: true });
export type InsertProductionRecord = z.infer<
  typeof insertProductionRecordSchema
>;
export type ProductionRecord = typeof productionRecordsTable.$inferSelect;
