/**
 * Builds the signed macOS app.
 *
 * Touch ID passkeys need the `keychain-access-groups` entitlement, and macOS
 * refuses to launch a Developer ID app carrying that entitlement unless a
 * Developer ID provisioning profile is embedded (launchd error 163). So the
 * passkey entitlements are only applied when a profile is present at
 * build/embedded.provisionprofile (or $PISTACHIO_PROVISIONING_PROFILE).
 *
 * The sentence the update dialog shows about this release is
 * release-notes/<version>.md. electron-builder writes it into the release
 * feed (latest-mac.yml, `releaseNotes`), which is where installed apps read
 * it from. The file is named by its version so a release can never go out
 * with the last one's sentence.
 *
 * Signing runs through scripts/codesign-retry/codesign, put first on PATH
 * here: Apple's timestamp server drops a request now and then, and without a
 * second try that one request costs the whole build (the file says more).
 * Each retry is noted in dist/codesign-retry.log.
 */
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { delimiter, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const appDirectory = resolve(fileURLToPath(new URL("..", import.meta.url)));
const profile =
  process.env.PISTACHIO_PROVISIONING_PROFILE ??
  resolve(appDirectory, "build/embedded.provisionprofile");
const withPasskeys = existsSync(profile);

const args = ["--mac", "--config", "electron-builder.yml", ...process.argv.slice(2)];
if (withPasskeys) {
  console.log(`dist-mac: embedding ${profile}; Touch ID passkeys enabled`);
  args.push(
    `--config.mac.provisioningProfile=${profile}`,
    // Helpers keep the base entitlements: the profile only covers the main
    // bundle ID, and macOS kills helpers that claim the keychain group.
    "--config.mac.entitlements=entitlements.mac.passkeys.plist",
  );
} else {
  console.warn(
    "dist-mac: no provisioning profile at build/embedded.provisionprofile; building without Touch ID passkey support",
  );
}

const { version } = JSON.parse(readFileSync(resolve(appDirectory, "package.json"), "utf8"));
const notes = resolve(appDirectory, "release-notes", `${version}.md`);
if (existsSync(notes) && readFileSync(notes, "utf8").trim() !== "") {
  console.log(`dist-mac: the update dialog will say what release-notes/${version}.md says`);
  args.push(`--config.releaseInfo.releaseNotesFile=${notes}`);
} else {
  console.warn(
    `dist-mac: no release-notes/${version}.md; the update dialog will not say what ${version} brings`,
  );
}

mkdirSync(resolve(appDirectory, "dist"), { recursive: true });
const env = {
  ...process.env,
  PATH: [resolve(appDirectory, "scripts/codesign-retry"), process.env.PATH].join(delimiter),
  CODESIGN_RETRY_LOG: process.env.CODESIGN_RETRY_LOG ?? resolve(appDirectory, "dist/codesign-retry.log"),
};

const cli = resolve(appDirectory, "node_modules/electron-builder/cli.js");
const result = spawnSync(process.execPath, [cli, ...args], { cwd: appDirectory, stdio: "inherit", env });
process.exit(result.status ?? 1);
