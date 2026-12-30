import { expect, test } from "@playwright/test";
import { ForcedQuitError, launchApp } from "./app";
import { closeApp } from "./chrome-harness";

test("close waits for Electron to exit before a profile can be reused", { tag: ["@startup"] }, async () => {
  const { app } = await launchApp();
  const child = app.process();
  await app.close();
  expect(child.exitCode).toBe(0);
  expect(child.signalCode).toBeNull();
});

test("a blocked quit reports a forced shutdown only after Electron exits", { tag: ["@startup"] }, async () => {
  const { app } = await launchApp();
  const child = app.process();
  try {
    await app.evaluate(({ app }) => {
      app.on("before-quit", (event) => event.preventDefault());
    });
    const closing = app.close();
    expect(app.close()).toBe(closing);
    await expect(closing).rejects.toThrow(ForcedQuitError);
    expect(child.signalCode).toBe("SIGKILL");
  } finally {
    // Teardown can accept a confirmed forced exit without starting another timer.
    await closeApp(app);
  }
});
