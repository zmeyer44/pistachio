import { availableParallelism } from "node:os";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    // Most of these files drive a real Chromium, a dozen processes apiece. At vitest's default (a worker a core,
    // less one) a run stood up over a hundred of them in 7 to 9 GB on a 16 GB Mac and the tests timed each other
    // out: 166 to 193 s with five failures, against 68 s and one at half the cores. `vitest run --maxWorkers=<n>`
    // says otherwise for one run.
    maxWorkers: Math.max(2, Math.floor(availableParallelism() / 2)),
    testTimeout: 60_000,
    hookTimeout: 60_000,
    // A temp folder for the run's profiles and fixtures, removed at the end.
    globalSetup: ["../../scripts/test-tmpdir.mjs"],
  },
});
