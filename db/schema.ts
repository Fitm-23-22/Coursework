import {
  pgTable,
  serial,
  varchar,
  text,
  timestamp,
  doublePrecision,
  integer,
  index,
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
}, (table) => [
  index("ts_data_dataset_idx").on(table.datasetId, table.timestamp),
]);

export const forecasts = pgTable("forecasts", {
  id: serial("id").primaryKey(),
  datasetId: integer("dataset_id").notNull().references(() => datasets.id, { onDelete: "cascade" }),
  method: varchar("method", { length: 20 }).notNull().default("polynomial"), // "polynomial" | "holt"
  degree: integer("degree"),      // for polynomial method
  alpha: doublePrecision("alpha"), // for holt method (level smoothing)
  beta: doublePrecision("beta"),   // for holt method (trend smoothing)
  mae: doublePrecision("mae"),
  rmse: doublePrecision("rmse"),
  r2: doublePrecision("r2"),
  steps: integer("steps").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const forecastValues = pgTable("forecast_values", {
  id: serial("id").primaryKey(),
  forecastId: integer("forecast_id").notNull().references(() => forecasts.id, { onDelete: "cascade" }),
  timestamp: timestamp("timestamp", { withTimezone: true }).notNull(),
  value: doublePrecision("value").notNull(),
});
