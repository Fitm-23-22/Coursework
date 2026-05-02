import { createRouter, publicQuery } from "./middleware";
import { datasetRouter } from "./routers/dataset";
import { analysisRouter } from "./routers/analysis";

export const appRouter = createRouter({
  ping: publicQuery.query(() => ({ ok: true, ts: Date.now() })),
  dataset: datasetRouter,
  analysis: analysisRouter,
});

export type AppRouter = typeof appRouter;
