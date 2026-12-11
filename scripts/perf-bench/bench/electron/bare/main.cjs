// Bare Electron for the benchmark: no app code at all. The window and its tab views are made by the driver
// (../probe.cjs, loaded through NODE_OPTIONS=--require as it is into Pistachio), so the two targets differ only in
// what Pistachio itself adds.
const { app } = require("electron");
// (The round's own empty profile — bench/batch.mjs — before anything of the session exists.)
if (process.env.BENCH_USER_DATA) app.setPath("userData", process.env.BENCH_USER_DATA);
app.on("window-all-closed", () => {});
