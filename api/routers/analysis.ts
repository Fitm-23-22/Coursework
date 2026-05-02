import { z } from "zod";
import { createRouter, publicQuery } from "../middleware";
import { getDb } from "../queries/connection";
import { timeSeriesData, forecasts, forecastValues } from "@db/schema";
import { eq, asc } from "drizzle-orm";

function parseTimeSeriesData(rows: { timestamp: Date; value: number }[]) {
  return rows
    .map((r) => ({ timestamp: r.timestamp.toISOString(), value: r.value }))
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
}

function descriptiveStats(values: number[]) {
  const n = values.length;
  const sum = values.reduce((a, b) => a + b, 0);
  const mean = sum / n;
  const variance = values.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / n;
  const stdDev = Math.sqrt(variance);
  const min = Math.min(...values);
  const max = Math.max(...values);
  return { n, mean, variance, stdDev, min, max };
}

function movingAverage(values: number[], window: number) {
  const result: number[] = [];
  for (let i = 0; i < values.length; i++) {
    if (i < window - 1) { result.push(NaN); continue; }
    let sum = 0;
    for (let j = 0; j < window; j++) sum += values[i - j];
    result.push(sum / window);
  }
  return result;
}

// Gaussian elimination with partial pivoting
function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = A.length;
  // Make copies to avoid mutating inputs
  const a = A.map((row) => [...row]);
  const bb = [...b];

  for (let i = 0; i < n; i++) {
    // Partial pivoting
    let maxRow = i;
    for (let k = i + 1; k < n; k++) {
      if (Math.abs(a[k][i]) > Math.abs(a[maxRow][i])) maxRow = k;
    }
    [a[i], a[maxRow]] = [a[maxRow], a[i]];
    [bb[i], bb[maxRow]] = [bb[maxRow], bb[i]];

    // Eliminate below
    for (let k = i + 1; k < n; k++) {
      const factor = a[k][i] / a[i][i];
      for (let j = i; j < n; j++) a[k][j] -= factor * a[i][j];
      bb[k] -= factor * bb[i];
    }
  }

  // Back substitution
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = 0;
    for (let j = i + 1; j < n; j++) sum += a[i][j] * x[j];
    x[i] = (bb[i] - sum) / a[i][i];
  }
  return x;
}

// Polynomial regression using normal equations (least squares)
function polyRegression(x: number[], y: number[], degree: number) {
  const n = x.length;
  const cols = degree + 1;

  // Build Vandermonde matrix and compute (X^T X) and (X^T y)
  const XtX: number[][] = Array.from({ length: cols }, () => new Array(cols).fill(0));
  const Xty: number[] = new Array(cols).fill(0);

  for (let i = 0; i < n; i++) {
    const powers: number[] = [];
    for (let d = 0; d <= degree; d++) powers.push(Math.pow(x[i], d));
    for (let r = 0; r < cols; r++) {
      for (let c = 0; c < cols; c++) {
        XtX[r][c] += powers[r] * powers[c];
      }
      Xty[r] += powers[r] * y[i];
    }
  }

  const coeffs = solveLinearSystem(XtX, Xty);

  return {
    coefficients: coeffs,
    predict: (xv: number) => {
      let result = 0;
      for (let d = 0; d <= degree; d++) result += coeffs[d] * Math.pow(xv, d);
      return result;
    },
  };
}

function mae(actual: number[], predicted: number[]) {
  let sum = 0, count = 0;
  for (let i = 0; i < actual.length; i++) {
    if (!isNaN(predicted[i])) { sum += Math.abs(actual[i] - predicted[i]); count++; }
  }
  return count > 0 ? sum / count : 0;
}

function rmse(actual: number[], predicted: number[]) {
  let sum = 0, count = 0;
  for (let i = 0; i < actual.length; i++) {
    if (!isNaN(predicted[i])) { sum += Math.pow(actual[i] - predicted[i], 2); count++; }
  }
  return count > 0 ? Math.sqrt(sum / count) : 0;
}

// K-fold cross-validation for polynomial degree selection
function autoPolyDegree(x: number[], y: number[]): { degree: number; coeffs: number[] } {
  if (x.length < 10) {
    const model = polyRegression(x, y, 2);
    return { degree: 2, coeffs: model.coefficients };
  }

  const k = 5; // 5-fold CV
  const foldSize = Math.floor(x.length / k);
  let bestDegree = 2;
  let bestMae = Infinity;

  for (const degree of [2, 3]) {
    let totalMae = 0;
    let validFolds = 0;

    for (let fold = 0; fold < k; fold++) {
      const testStart = fold * foldSize;
      const testEnd = fold === k - 1 ? x.length : testStart + foldSize;

      const trainX: number[] = [];
      const trainY: number[] = [];
      const testX: number[] = [];
      const testY: number[] = [];

      for (let i = 0; i < x.length; i++) {
        if (i >= testStart && i < testEnd) {
          testX.push(x[i]);
          testY.push(y[i]);
        } else {
          trainX.push(x[i]);
          trainY.push(y[i]);
        }
      }

      if (trainX.length < degree + 1) continue;

      const model = polyRegression(trainX, trainY, degree);
      const preds = testX.map((xv) => model.predict(xv));
      totalMae += mae(testY, preds);
      validFolds++;
    }

    if (validFolds > 0) {
      const avgMae = totalMae / validFolds;
      if (avgMae < bestMae) {
        bestMae = avgMae;
        bestDegree = degree;
      }
    }
  }

  const finalModel = polyRegression(x, y, bestDegree);
  return { degree: bestDegree, coeffs: finalModel.coefficients };
}

export const analysisRouter = createRouter({
  descriptive: publicQuery
    .input(z.object({ datasetId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      const rows = await db.select().from(timeSeriesData)
        .where(eq(timeSeriesData.datasetId, input.datasetId))
        .orderBy(asc(timeSeriesData.timestamp));
      if (rows.length === 0) return null;
      const values = rows.map((r) => r.value);
      return {
        stats: descriptiveStats(values),
        data: parseTimeSeriesData(rows),
        movingAverage: movingAverage(values, 7).map((v) => (isNaN(v) ? null : v)),
      };
    }),

  smoothing: publicQuery
    .input(z.object({
      datasetId: z.number(),
      degree: z.number().min(1).max(29).optional(),
      steps: z.number().min(1).max(100).default(10),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      const rows = await db.select().from(timeSeriesData)
        .where(eq(timeSeriesData.datasetId, input.datasetId))
        .orderBy(asc(timeSeriesData.timestamp));
      if (rows.length === 0) return null;

      const values = rows.map((r) => r.value);
      const n = values.length;
      const x = values.map((_, i) => i);

      const auto = autoPolyDegree(x, values);
      const degree = input.degree ?? auto.degree;

      // Warn if degree approaches n-1 (interpolation territory)
      const isOverfitting = degree > n / 2;

      const model = polyRegression(x, values, degree);
      const fitted = x.map((xv) => model.predict(xv));
      const lastX = x[x.length - 1];
      const fcast: number[] = [];
      for (let h = 1; h <= input.steps; h++) {
        fcast.push(model.predict(lastX + h));
      }

      const split = Math.max(degree + 2, Math.floor(n * 0.8));
      const trainX = x.slice(0, split);
      const trainY = values.slice(0, split);
      const testX = x.slice(split);
      const testY = values.slice(split);

      const trainModel = polyRegression(trainX, trainY, degree);
      const testPred = testX.map((xv) => trainModel.predict(xv));
      const maeVal = mae(testY, testPred);
      const rmseVal = rmse(testY, testPred);

      const meanY = values.reduce((a, b) => a + b, 0) / n;
      const ssTot = values.reduce((a, b) => a + Math.pow(b - meanY, 2), 0);
      const ssRes = values.reduce((a, b, i) => a + Math.pow(b - fitted[i], 2), 0);
      const r2 = ssTot > 0 ? 1 - ssRes / ssTot : 0;

      const lastDate = new Date(rows[rows.length - 1].timestamp);
      const dayMs = 24 * 60 * 60 * 1000;
      const forecastRows = fcast.map((v, i) => ({
        timestamp: new Date(lastDate.getTime() + (i + 1) * dayMs).toISOString(),
        value: Number(v.toFixed(4)),
      }));

      return {
        degree,
        r2,
        mae: maeVal,
        rmse: rmseVal,
        isOverfitting,
        data: parseTimeSeriesData(rows),
        fitted: fitted.map((v) => Number(v.toFixed(4))),
        forecast: forecastRows,
      };
    }),

  saveForecast: publicQuery
    .input(z.object({
      datasetId: z.number(),
      alpha: z.number().optional(),
      beta: z.number().optional(),
      degree: z.number().optional(),
      r2: z.number().optional(),
      mae: z.number(),
      rmse: z.number(),
      steps: z.number(),
      forecastRows: z.array(z.object({ timestamp: z.string(), value: z.number() })),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      const [fc] = await db.insert(forecasts).values({
        datasetId: input.datasetId,
        alpha: input.degree ?? 0,
        mae: input.mae,
        rmse: input.rmse,
        steps: input.steps,
      }).returning();
      if (input.forecastRows.length > 0) {
        await db.insert(forecastValues).values(
          input.forecastRows.map((r) => ({
            forecastId: fc.id,
            timestamp: new Date(r.timestamp),
            value: r.value,
          }))
        );
      }
      return fc;
    }),

  listForecasts: publicQuery
    .input(z.object({ datasetId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      return db.select().from(forecasts)
        .where(eq(forecasts.datasetId, input.datasetId))
        .orderBy(asc(forecasts.createdAt));
    }),
});
