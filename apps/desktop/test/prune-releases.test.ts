import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";

const current = "1.2.0";
const feed = `version: ${current}\n`;
const artifact = (version: string, suffix = ".dmg") => `Pistachio-${version}-arm64${suffix}`;
const required = [".dmg", "-mac.zip", "-mac.zip.blockmap"].map((suffix) => artifact(current, suffix));

/** Run the real CLI against a disposable dist/. Its PATH contains only the fixture's read-only AWS stub. */
function fixture(older: string[]) {
  const root = mkdtempSync(join(tmpdir(), "prune-releases-"));
  const dist = join(root, "dist");
  const script = join(root, "scripts", "prune-releases.mjs");
  mkdirSync(join(root, "scripts"));
  mkdirSync(dist);
  copyFileSync(new URL("../scripts/prune-releases.mjs", import.meta.url), script);
  writeFileSync(join(root, "package.json"), JSON.stringify({ version: current }));
  writeFileSync(join(dist, "latest-mac.yml"), feed);
  writeFileSync(join(root, "published.yml"), feed);
  const names = [...required, ...older];
  for (const name of names) writeFileSync(join(dist, name), "abc");
  const publish = (files: string[]) => writeFileSync(join(root, "objects.json"), JSON.stringify(files.map((name) => [`releases/${name}`, 3])));
  publish(names);
  writeFileSync(join(root, "aws"), `#!/bin/sh
case "$*" in
  "s3 cp s3://harbor-public/releases/latest-mac.yml - --endpoint-url https://r2.invalid") /bin/cat published.yml ;;
  "s3api list-objects-v2 --bucket harbor-public --prefix releases/"*) /bin/cat objects.json ;;
  *) exit 1 ;;
esac
`, { mode: 0o755 });
  const run = (keep?: string, ...args: string[]) => spawnSync(process.execPath, [script, ...args], {
    cwd: root,
    env: { PATH: root, PISTACHIO_KEEP_RELEASES: keep, R2_ENDPOINT: "https://r2.invalid" },
    encoding: "utf8",
  });
  return { root, dist, files: () => readdirSync(dist).sort(), run, publish };
}

test("the default keeps three earlier versions in numeric order, plus the current and newer releases", () => {
  const keep = ["1.1.11", "1.1.10", "1.1.9", "1.3.0", "2.0.0"].map((version) => artifact(version));
  const old = [".dmg", ".dmg.blockmap", "-mac.zip", "-mac.zip.blockmap"].map((suffix) => artifact("1.1.8", suffix));
  const { files, run } = fixture([...keep, ...old, artifact("0.99.0")]);
  expect(run(undefined, "--apply").status).toBe(0);
  expect(files()).toEqual([...required, ...keep, "latest-mac.yml"].sort());
});

test("a custom limit counts versions, even when a retained version has several files", () => {
  const keep = [artifact("1.1.10"), artifact("1.1.10", "-mac.zip")];
  const { files, run } = fixture([...keep, artifact("1.1.9")]);
  expect(run("1", "--apply").status).toBe(0);
  expect(files()).toEqual([...required, ...keep, "latest-mac.yml"].sort());
});

test.each(["", "  ", "-1", "1.5", "1e2", "0x0", "9007199254740992"])("invalid retention %j fails before deletion", (value) => {
  const { files, run } = fixture([artifact("1.1.0")]);
  const before = files();
  const result = run(value, "--apply");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("PISTACHIO_KEEP_RELEASES");
  expect(files()).toEqual(before);
});

test("preview works offline, all disables cleanup, and conflicting flags are rejected", () => {
  const old = artifact("1.1.0");
  const { files, run, root } = fixture([old]);
  unlinkSync(join(root, "aws"));
  const before = files();
  expect(run("0").stdout).toContain(old);
  expect(run("0", "--dry").stdout).toContain(old);
  expect(run("all", "--apply").status).toBe(0);
  expect(run("0", "--dry", "--apply").status).toBe(1);
  expect(files()).toEqual(before);
});

test("zero removes only uploaded older artifacts and leaves logs, directories and links alone", () => {
  const old = artifact("1.0.0");
  const missing = artifact("1.0.0", ".dmg.blockmap");
  const mismatch = artifact("1.0.0", "-mac.zip");
  const { dist, files, run, publish } = fixture([old, missing, mismatch, "codesign-retry.log", "Pistachio-0.9.0-x64.dmg"]);
  mkdirSync(join(dist, artifact("0.8.0")));
  symlinkSync(join(dist, required[0]!), join(dist, artifact("0.7.0")));
  publish(files().filter((name) => name !== missing));
  writeFileSync(join(dist, mismatch), "different size");
  const before = files();
  const result = run("0", "--apply");
  expect(result.status).toBe(0);
  expect(result.stderr).toContain(missing);
  expect(result.stderr).toContain(mismatch);
  expect(files()).toEqual(before.filter((name) => name !== old));
});

test.each(["stale feed", "wrong version", "partial upload", "size mismatch", "listing failure"])("no deletions with a %s", (problem) => {
  const old = artifact("1.1.0");
  const { root, dist, files, run, publish } = fixture([old]);
  if (problem === "stale feed") writeFileSync(join(root, "published.yml"), feed + "releaseNotes: different\n");
  if (problem === "wrong version") {
    for (const path of [join(root, "published.yml"), join(dist, "latest-mac.yml")]) writeFileSync(path, "version: 1.1.0\n");
  }
  if (problem === "partial upload") publish([old, ...required.slice(0, 2)]);
  if (problem === "size mismatch") writeFileSync(join(dist, artifact(current)), "a different DMG");
  if (problem === "listing failure") unlinkSync(join(root, "objects.json"));
  const before = files();
  expect(run("0", "--apply").status).toBe(1);
  expect(files()).toEqual(before);
});
