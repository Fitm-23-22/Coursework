import {
  pgTable,
  serial,
  varchar,
  text,
  timestamp,
  doublePrecision,
  integer,
} from "drizzle-orm/pg-core";

export const datasets = pgTable("datasets", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const timeSeriesData = pgTable("time_series_data", {
  id: serial("id").primaryKey(),
  datasetId: integer("dataset_id").notNull().references(() => datasets.id, { onDelete: "cascade" }),
  timestamp: timestamp("timestamp", { withTimezone: true }).notNull(),
  value: doublePrecision("value").notNull(),
});

export const forecasts = pgTable("forecasts", {
  id: serial("id").primaryKey(),
  datasetId: integer("dataset_id").notNull().references(() => datasets.id, { onDelete: "cascade" }),
  alpha: doublePrecision("alpha").notNull(),
  mae: doublePrecision("mae"),
  rmse: doublePrecision("rmse"),
  steps: integer("steps").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const forecastValues = pgTable("forecast_values", {
  id: serial("id").primaryKey(),
  forecastId: integer("forecast_id").notNull().references(() => forecasts.id, { onDelete: "cascade" }),
  timestamp: timestamp("timestamp", { withTimezone: true }).notNull(),
  value: doublePrecision("value").notNull(),
});
