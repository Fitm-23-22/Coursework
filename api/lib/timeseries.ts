/**
 * Time-series analysis & forecasting algorithms.
 * Extracted from the router into a standalone, testable module.
 */

export interface TimeSeriesPoint {
  timestamp: string;
  value: number;
}

export interface HoltResult {
  fitted: number[];
  forecast: number[];
  alpha: number;
  beta: number;
}

/** Descriptive statistics */
export function descriptiveStats(values: number[]) {
  const n = values.length;
  const sum = values.reduce((a, b) => a + b, 0);
  const mean = sum / n;
  const variance = values.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / n;
  const stdDev = Math.sqrt(variance);
  const min = Math.min(...values);
  const max = Math.max(...values);
  return { n, mean, variance, stdDev, min, max };
}

/** Simple moving average */
export function movingAverage(values: number[], window: number): number[] {
  const result: number[] = [];
  for (let i = 0; i < values.length; i++) {
    if (i < window - 1) { result.push(NaN); continue; }
    let sum = 0;
    for (let j = 0; j < window; j++) sum += values[i - j];
    result.push(sum / window);
  }
  return result;
}

/** Gaussian elimination with partial pivoting and singular-matrix guard */
export function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = A.length;
  const a = A.map((row) => [...row]);
  const bb = [...b];

  for (let i = 0; i < n; i++) {
    let maxRow = i;
    for (let k = i + 1; k < n; k++) {
      if (Math.abs(a[k][i]) > Math.abs(a[maxRow][i])) maxRow = k;
    }
    if (Math.abs(a[maxRow][i]) < 1e-10) {
      throw new Error("Singular matrix: cannot solve the linear system.");
    }
    [a[i], a[maxRow]] = [a[maxRow], a[i]];
    [bb[i], bb[maxRow]] = [bb[maxRow], bb[i]];

    for (let k = i + 1; k < n; k++) {
      const factor = a[k][i] / a[i][i];
      for (let j = i; j < n; j++) a[k][j] -= factor * a[i][j];
      bb[k] -= factor * bb[i];
    }
  }

  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = 0;
    for (let j = i + 1; j < n; j++) sum += a[i][j] * x[j];
    x[i] = (bb[i] - sum) / a[i][i];
  }
  return x;
}

/** Polynomial regression via normal equations */
export function polyRegression(x: number[], y: number[], degree: number) {
  const n = x.length;
  const cols = degree + 1;
  const XtX: number[][] = Array.from({ length: cols }, () => new Array(cols).fill(0));
  const Xty: number[] = new Array(cols).fill(0);

  for (let i = 0; i < n; i++) {
    const powers: number[] = [];
    for (let d = 0; d <= degree; d++) powers.push(Math.pow(x[i], d));
    for (let r = 0; r < cols; r++) {
      for (let c = 0; c < cols; c++) XtX[r][c] += powers[r] * powers[c];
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

/** Mean absolute error */
export function mae(actual: number[], predicted: number[]) {
  let sum = 0, count = 0;
  for (let i = 0; i < actual.length; i++) {
    if (!isNaN(predicted[i])) { sum += Math.abs(actual[i] - predicted[i]); count++; }
  }
  return count > 0 ? sum / count : 0;
}

/** Root mean squared error */
export function rmse(actual: number[], predicted: number[]) {
  let sum = 0, count = 0;
  for (let i = 0; i < actual.length; i++) {
    if (!isNaN(predicted[i])) { sum += Math.pow(actual[i] - predicted[i], 2); count++; }
  }
  return count > 0 ? Math.sqrt(sum / count) : 0;
}

/** Coefficient of determination R² */
export function r2(actual: number[], predicted: number[]) {
  const n = actual.length;
  const mean = actual.reduce((a, b) => a + b, 0) / n;
  const ssTot = actual.reduce((a, b) => a + Math.pow(b - mean, 2), 0);
  const ssRes = actual.reduce((a, b, i) => a + Math.pow(b - predicted[i], 2), 0);
  return ssTot > 0 ? 1 - ssRes / ssTot : 0;
}

/** K-fold cross-validation for polynomial degree */
export function autoPolyDegree(x: number[], y: number[]): { degree: number; coeffs: number[] } {
  if (x.length < 10) {
    const model = polyRegression(x, y, 2);
    return { degree: 2, coeffs: model.coefficients };
  }

  const k = 5;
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
        if (i >= testStart && i < testEnd) { testX.push(x[i]); testY.push(y[i]); }
        else { trainX.push(x[i]); trainY.push(y[i]); }
      }
      if (trainX.length < degree + 1) continue;
      const model = polyRegression(trainX, trainY, degree);
      const preds = testX.map((xv) => model.predict(xv));
      totalMae += mae(testY, preds);
      validFolds++;
    }
    if (validFolds > 0) {
      const avgMae = totalMae / validFolds;
      if (avgMae < bestMae) { bestMae = avgMae; bestDegree = degree; }
    }
  }

  const finalModel = polyRegression(x, y, bestDegree);
  return { degree: bestDegree, coeffs: finalModel.coefficients };
}

/** Holt's exponential smoothing (level + trend) */
export function holtSmoothing(y: number[], alpha: number, beta: number): HoltResult {
  const n = y.length;
  let level = y[0];
  let trend = y[1] - y[0];
  const fitted: number[] = [];

  for (let t = 0; t < n; t++) {
    if (t === 0) {
      fitted.push(y[0]);
      continue;
    }
    const forecastPrev = level + trend;
    const error = y[t] - forecastPrev;
    level = level + trend + alpha * error;
    trend = trend + beta * error;
    fitted.push(level + trend);
  }

  const forecast: number[] = [];
  for (let h = 1; h <= n; h++) {
    forecast.push(level + h * trend);
  }
  return { fitted, forecast, alpha, beta };
}

/** Auto-detect time-step (median delta in ms) from sorted timestamps */
export function autoStepMs(timestamps: Date[]): number {
  if (timestamps.length < 2) return 24 * 60 * 60 * 1000; // fallback: 1 day
  const deltas: number[] = [];
  for (let i = 1; i < timestamps.length; i++) {
    deltas.push(timestamps[i].getTime() - timestamps[i - 1].getTime());
  }
  deltas.sort((a, b) => a - b);
  const mid = Math.floor(deltas.length / 2);
  const median = deltas.length % 2 === 0
    ? (deltas[mid - 1] + deltas[mid]) / 2
    : deltas[mid];
  return median > 0 ? median : 24 * 60 * 60 * 1000;
}

/** Build forecast timestamps from last known date */
export function forecastTimestamps(
  lastDate: Date,
  stepMs: number,
  steps: number
): string[] {
  const out: string[] = [];
  for (let i = 1; i <= steps; i++) {
    out.push(new Date(lastDate.getTime() + i * stepMs).toISOString());
  }
  return out;
}
