import { z } from "zod";
import { createRouter, publicQuery } from "../middleware";
import { getDb } from "../queries/connection";
import { datasets, timeSeriesData } from "@db/schema";
import { eq, asc, desc } from "drizzle-orm";

export const datasetRouter = createRouter({
  list: publicQuery.query(async () => {
    const db = await getDb();
    return db.select().from(datasets).orderBy(desc(datasets.createdAt));
  }),

  create: publicQuery
    .input(z.object({ name: z.string().min(1), description: z.string().optional() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      const [item] = await db.insert(datasets).values(input).returning();
      return item;
    }),

  get: publicQuery
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      const [ds] = await db.select().from(datasets).where(eq(datasets.id, input.id));
      if (!ds) throw new Error("Dataset not found");
      const data = await db
        .select()
        .from(timeSeriesData)
        .where(eq(timeSeriesData.datasetId, input.id))
        .orderBy(asc(timeSeriesData.timestamp));
      return { dataset: ds, data };
    }),

  delete: publicQuery
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      await db.delete(datasets).where(eq(datasets.id, input.id));
      return { success: true };
    }),

  importData: publicQuery
    .input(
      z.object({
        datasetId: z.number(),
        rows: z.array(
          z.object({
            timestamp: z.string(),
            value: z.number(),
          })
        ),
      })
    )
    .mutation(async ({ input }) => {
      const db = await getDb();
      const values = input.rows.map((r) => ({
        datasetId: input.datasetId,
        timestamp: new Date(r.timestamp),
        value: r.value,
      }));
      await db.insert(timeSeriesData).values(values);
      return { imported: values.length };
    }),
});
