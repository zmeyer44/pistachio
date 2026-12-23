import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { PistachioApi } from "@pistachio/shell-contracts/ipc";
import { shellReady } from "./windows";
import { launchApp } from "./app";

/**
 * "What's new" after an update: an install that last saw an old build's news
 * comes up on a newer one, is told once, and is not told again. The page's
 * words and pictures are whatever the releases in the build say
 * (packages/shell-ui/src/whats-new), so nothing here names them: the run takes
 * itself for a far-future build (`PISTACHIO_WHATS_NEW`), which makes every
 * release in the list one it has.
 */

const BUILD = "99.0.0";

const whatsNewState = (shell: Page) => shell.evaluate(() => (window as unknown as { pistachio: PistachioApi }).pistachio.getWhatsNew());

test("the first run after an update tells what is new, once", { tag: ["@settings"] }, async () => {
  const options = { settings: { onboarding: { completed: true } }, env: { PISTACHIO_WHATS_NEW: BUILD } };
  const launched = await launchApp({ ...options, files: { "whats-new.json": { seen: "0.0.1" } }, name: "whats-new" });
  const { userData } = launched;
  let { app } = launched;
  try {
    // Up by itself, over the page, on the news since the build last seen.
    let shell = await shellReady(app);
    const dialog = shell.getByTestId("whats-new");
    await expect(dialog).toBeVisible();
    // Told from the moment it is drawn, not from its closing: there are ways out of it that do not ask (⌘, ⌘L).
    await expect.poll(() => whatsNewState(shell)).toEqual({ version: BUILD, seen: BUILD, due: false });

    // Paged to its end: every feature has its words and something drawn on its stage.
    const next = shell.getByTestId("whats-new-next");
    const stage = shell.getByTestId("whats-new-stage");
    const told: string[] = [];
    for (;;) {
      const feature = `${await dialog.getAttribute("data-version")}:${await dialog.getAttribute("data-feature")}`;
      expect(told).not.toContain(feature);
      told.push(feature);
      await expect(dialog.getByRole("heading")).not.toBeEmpty();
      // A picture out of the build has loaded; a scene has drawn something.
      await expect
        .poll(() =>
          stage.evaluate((element) => {
            const pictures = [...element.querySelectorAll("img")].filter((image) => getComputedStyle(image).display !== "none");
            return pictures.length > 0 ? pictures.every((image) => image.complete && image.naturalWidth > 0) : element.querySelector(".whats-new-scene *") !== null;
          }),
        )
        .toBe(true);
      if ((await next.textContent()) === "Done") break;
      await next.click();
      await expect.poll(async () => `${await dialog.getAttribute("data-version")}:${await dialog.getAttribute("data-feature")}`).not.toBe(feature);
    }
    expect(told.length).toBeGreaterThan(0);

    // Done: down, and written down as told — and not back up, the screen free again.
    await next.click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(async () => JSON.parse(await readFile(join(userData, "whats-new.json"), "utf8")) as unknown).toEqual({ seen: BUILD });

    // The next launch of the same build says nothing.
    await app.close();
    ({ app } = await launchApp({ ...options, userData }));
    shell = await shellReady(app);
    // (The window is up, where the page would be: shellReady waits for the snapshot the page waits for.)
    expect(await whatsNewState(shell)).toEqual({ version: BUILD, seen: BUILD, due: false });
    await expect(shell.getByTestId("whats-new")).toHaveCount(0);

    // It is still there to be asked for, in Settings → About.
    await shell.keyboard.press("Meta+,");
    const page = shell.getByTestId("settings-page");
    await page.getByRole("button", { name: "About", exact: true }).click();
    await page.getByTestId("whats-new-open").click();
    await expect(shell.getByTestId("whats-new")).toBeVisible();
    await shell.getByTestId("whats-new-close").click();
    await expect(shell.getByTestId("whats-new")).toHaveCount(0);
  } finally {
    await app.close();
  }
});
