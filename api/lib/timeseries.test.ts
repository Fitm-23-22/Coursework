import { describe, it, expect } from "vitest";
import {
  descriptiveStats,
  movingAverage,
  solveLinearSystem,
  polyRegression,
  mae,
  rmse,
  r2,
  autoPolyDegree,
  holtSmoothing,
  autoStepMs,
  forecastTimestamps,
} from "./timeseries";

describe("descriptiveStats", () => {
  it("computes basic statistics correctly", () => {
    const values = [1, 2, 3, 4, 5];
    const stats = descriptiveStats(values);
    expect(stats.n).toBe(5);
    expect(stats.mean).toBe(3);
    expect(stats.min).toBe(1);
    expect(stats.max).toBe(5);
    expect(stats.stdDev).toBeCloseTo(Math.sqrt(2), 5);
  });
});

describe("movingAverage", () => {
  it("returns NaN for initial incomplete windows", () => {
    const result = movingAverage([1, 2, 3, 4, 5], 3);
    expect(result[0]).toBeNaN();
    expect(result[1]).toBeNaN();
    expect(result[2]).toBe(2);
    expect(result[4]).toBe(4);
  });
});

describe("solveLinearSystem", () => {
  it("solves a simple 2x2 system", () => {
    const A = [[2, 1], [1, 3]];
    const b = [5, 8];
    const x = solveLinearSystem(A, b);
    expect(x[0]).toBeCloseTo(1.4, 5);
    expect(x[1]).toBeCloseTo(2.2, 5);
  });

  it("throws on singular matrix", () => {
    const A = [[1, 2], [2, 4]]; // det = 0
    const b = [3, 6];
    expect(() => solveLinearSystem(A, b)).toThrow("Singular matrix");
  });
});

describe("polyRegression", () => {
  it("fits a quadratic trend exactly for y = x^2", () => {
    const x = [0, 1, 2, 3, 4];
    const y = [0, 1, 4, 9, 16];
    const model = polyRegression(x, y, 2);
    expect(model.coefficients[0]).toBeCloseTo(0, 5);
    expect(model.coefficients[1]).toBeCloseTo(0, 5);
    expect(model.coefficients[2]).toBeCloseTo(1, 5);
  });
});

describe("mae / rmse / r2", () => {
  it("mae computes mean absolute error", () => {
    expect(mae([1, 2, 3], [1.5, 2.5, 2.5])).toBeCloseTo(0.5, 5);
  });

  it("rmse computes root mean squared error", () => {
    expect(rmse([1, 2, 3], [1, 2, 3])).toBe(0);
  });

  it("r2 returns 1 for perfect fit", () => {
    expect(r2([1, 2, 3], [1, 2, 3])).toBe(1);
  });

  it("r2 returns 0 for constant prediction equal to mean", () => {
    const actual = [1, 2, 3];
    const pred = [2, 2, 2];
    expect(r2(actual, pred)).toBeCloseTo(0, 5);
  });
});

describe("autoPolyDegree", () => {
  it("returns degree 2 for small datasets", () => {
    const x = [0, 1, 2, 3, 4];
    const y = [1, 2, 3, 4, 5];
    const result = autoPolyDegree(x, y);
    expect(result.degree).toBe(2);
  });
});

describe("holtSmoothing", () => {
  it("returns fitted and forecast arrays of correct length", () => {
    const y = [10, 12, 14, 16, 18];
    const result = holtSmoothing(y, 0.3, 0.1);
    expect(result.fitted.length).toBe(5);
    expect(result.forecast.length).toBe(5);
    expect(result.alpha).toBe(0.3);
    expect(result.beta).toBe(0.1);
  });
});

describe("autoStepMs", () => {
  it("returns one day for daily timestamps", () => {
    const dates = [
      new Date("2025-01-01"),
      new Date("2025-01-02"),
      new Date("2025-01-03"),
    ];
    expect(autoStepMs(dates)).toBe(24 * 60 * 60 * 1000);
  });

  it("returns one hour for hourly timestamps", () => {
    const base = new Date("2025-01-01T00:00:00").getTime();
    const dates = [
      new Date(base),
      new Date(base + 60 * 60 * 1000),
      new Date(base + 2 * 60 * 60 * 1000),
    ];
    expect(autoStepMs(dates)).toBe(60 * 60 * 1000);
  });
});

describe("forecastTimestamps", () => {
  it("generates correct future timestamps", () => {
    const last = new Date("2025-01-01");
    const step = 24 * 60 * 60 * 1000;
    const result = forecastTimestamps(last, step, 3);
    expect(result[0]).toBe("2025-01-02T00:00:00.000Z");
    expect(result[2]).toBe("2025-01-04T00:00:00.000Z");
  });
});
