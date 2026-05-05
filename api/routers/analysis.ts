import { z } from "zod";
import { createRouter, publicQuery } from "../middleware";
import { getDb } from "../queries/connection";
import { timeSeriesData, forecasts, forecastValues } from "@db/schema";
import { eq, asc } from "drizzle-orm";
import {
  descriptiveStats,
  movingAverage,
  polyRegression,
  autoPolyDegree,
  mae,
  rmse,
  r2,
  autoStepMs,
  forecastTimestamps,
  holtSmoothing,
} from "../lib/timeseries";

export const analysisRouter = createRouter({
  descriptive: publicQuery
    .input(z.object({ datasetId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      const rows = await db
        .select()
        .from(timeSeriesData)
        .where(eq(timeSeriesData.datasetId, input.datasetId))
        .orderBy(asc(timeSeriesData.timestamp));

      const values = rows.map((r) => r.value);
      if (values.length === 0) return null;

      const stats = descriptiveStats(values);
      const ma = movingAverage(values, 7);
      return { stats, movingAverage: ma, data: rows };
    }),

  smoothing: publicQuery
    .input(
      z.object({
        datasetId: z.number(),
        degree: z.number().optional(),
        steps: z.number().default(10),
        method: z.enum(["polynomial", "holt"]).default("polynomial"),
        alpha: z.number().min(0).max(1).optional(),
        beta: z.number().min(0).max(1).optional(),
      })
    )
    .query(async ({ input }) => {
      const db = await getDb();
      const rows = await db
        .select()
        .from(timeSeriesData)
        .where(eq(timeSeriesData.datasetId, input.datasetId))
        .orderBy(asc(timeSeriesData.timestamp));

      if (rows.length < 2) {
        return { error: "Need at least 2 data points" };
      }

      const values = rows.map((r) => r.value);
      const x = Array.from({ length: rows.length }, (_, i) => i);
      const trainEnd = Math.floor(rows.length * 0.8);
      const trainX = x.slice(0, trainEnd);
      const trainY = values.slice(0, trainEnd);
      const testY = values.slice(trainEnd);

      // Auto-detect time step
      const dates = rows.map((r) => new Date(r.timestamp));
      const stepMs = autoStepMs(dates);

      let fitted: number[] = [];
      let forecastVals: number[] = [];
      let degree: number | undefined;
      let alphaUsed: number | undefined;
      let betaUsed: number | undefined;

      try {
        if (input.method === "polynomial") {
          const deg = input.degree ?? autoPolyDegree(trainX, trainY).degree;
          degree = deg;
          const model = polyRegression(x, values, deg);
          fitted = x.map((xv) => model.predict(xv));
          for (let i = 1; i <= input.steps; i++) {
            forecastVals.push(model.predict(rows.length - 1 + i));
          }
        } else {
          // Holt's exponential smoothing
          const a = input.alpha ?? 0.3;
          const b = input.beta ?? 0.1;
          alphaUsed = a;
          betaUsed = b;
          const result = holtSmoothing(values, a, b);
          fitted = result.fitted;
          forecastVals = result.forecast.slice(0, input.steps);
        }

        // Quality metrics on TEST set only
        const testPred = fitted.slice(trainEnd);
        const testMae = mae(testY, testPred);
        const testRmse = rmse(testY, testPred);
        const testR2 = r2(testY, testPred);

        const lastDate = dates[dates.length - 1];
        const forecastDates = forecastTimestamps(lastDate, stepMs, input.steps);

        return {
          fitted,
          forecast: forecastDates.map((t, i) => ({
            timestamp: t,
            value: forecastVals[i] ?? 0,
          })),
          metrics: {
            mae: testMae,
            rmse: testRmse,
            r2: testR2,
            degree,
            alpha: alphaUsed,
            beta: betaUsed,
            testSplit: `${trainEnd}/${rows.length - trainEnd}`,
          },
          method: input.method,
        };
      } catch (err: any) {
        if (err.message?.includes("Singular matrix")) {
          return { error: "Model failed: singular matrix. Try a smaller degree or more data points." };
        }
        throw err;
      }
    }),

  saveForecast: publicQuery
    .input(
      z.object({
        datasetId: z.number(),
        method: z.enum(["polynomial", "holt"]),
        degree: z.number().optional(),
        alpha: z.number().optional(),
        beta: z.number().optional(),
        mae: z.number().optional(),
        rmse: z.number().optional(),
        r2: z.number().optional(),
        steps: z.number(),
        forecast: z.array(z.object({ timestamp: z.string(), value: z.number() })),
      })
    )
    .mutation(async ({ input }) => {
      const db = await getDb();
      const [forecastRecord] = await db
        .insert(forecasts)
        .values({
          datasetId: input.datasetId,
          method: input.method,
          degree: input.degree ?? null,
          alpha: input.alpha ?? null,
          beta: input.beta ?? null,
          mae: input.mae ?? null,
          rmse: input.rmse ?? null,
          r2: input.r2 ?? null,
          steps: input.steps,
        })
        .returning();

      const values = input.forecast.map((f) => ({
        forecastId: forecastRecord.id,
        timestamp: new Date(f.timestamp),
        value: f.value,
      }));
      await db.insert(forecastValues).values(values);

      return { saved: values.length, forecastId: forecastRecord.id };
    }),
});
