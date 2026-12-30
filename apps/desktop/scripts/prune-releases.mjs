/**
 * Optional local cleanup after release verification and upload (docs/releasing.md §4).
 * Preview candidates offline by default. Only --apply checks R2 and removes files.
 */
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const ARTIFACT = /^Pistachio-(\d+\.\d+\.\d+)-arm64(?:\.dmg|-mac\.zip)(?:\.blockmap)?$/;
const compareVersions = new Intl.Collator("en", { numeric: true }).compare;

/** Keep the current and any newer releases outside the budget for older versions. */
export function releasesToPrune(names, keep, current) {
  if (!/^\d+\.\d+\.\d+$/.test(current)) throw new Error("Expected a major.minor.patch desktop version");
  const byVersion = new Map();
  for (const name of names) {
    const version = ARTIFACT.exec(name)?.[1];
    if (!version || compareVersions(version, current) >= 0) continue;
    if (!byVersion.has(version)) byVersion.set(version, []);
    byVersion.get(version).push(name);
  }
  return [...byVersion.keys()]
    .sort((a, b) => compareVersions(b, a))
    .slice(keep)
    .flatMap((version) => byVersion.get(version));
}

/** The feed is published last. Check it and all three required uploads before unlinking anything. */
function verifiedUploads(dist, version, endpoint) {
  if (!endpoint) throw new Error("Set R2_ENDPOINT as for the release upload");
  const aws = (...args) => execFileSync("aws", [...args, "--endpoint-url", endpoint], { encoding: "utf8", timeout: 60_000 });
  const feed = readFileSync(join(dist, "latest-mac.yml"), "utf8");
  if (!feed.split(/\r?\n/).includes(`version: ${version}`) || feed !== aws("s3", "cp", "s3://harbor-public/releases/latest-mac.yml", "-")) {
    throw new Error(`The local and published feeds must both match release ${version}`);
  }
  const listing = aws(
    "s3api", "list-objects-v2", "--bucket", "harbor-public", "--prefix", "releases/",
    "--query", "Contents[].[Key,Size]", "--output", "json",
  );
  const sizes = new Map(JSON.parse(listing));
  const uploadedSize = (file) => {
    const local = lstatSync(join(dist, file));
    return local.isFile() && sizes.get(`releases/${file}`) === local.size ? local.size : 0;
  };
  for (const suffix of [".dmg", "-mac.zip", "-mac.zip.blockmap"]) {
    const name = `Pistachio-${version}-arm64${suffix}`;
    if (!uploadedSize(name)) throw new Error(`Missing or mismatched upload for ${name}`);
  }
  return uploadedSize;
}

function main(args, env) {
  if (args.length > 1 || (args.length && !["--dry", "--apply"].includes(args[0]))) {
    throw new Error("Usage: node scripts/prune-releases.mjs [--dry | --apply]");
  }
  const setting = env.PISTACHIO_KEEP_RELEASES ?? "3";
  if (setting === "all") return;
  if (!/^\d+$/.test(setting) || !Number.isSafeInteger(Number(setting))) {
    throw new Error('PISTACHIO_KEEP_RELEASES must be a nonnegative whole number or "all"');
  }

  const appDirectory = fileURLToPath(new URL("..", import.meta.url));
  const dist = join(appDirectory, "dist");
  if (!existsSync(dist)) return;
  if (!lstatSync(dist).isDirectory()) throw new Error("Expected dist/ to be a local directory");
  const { version } = JSON.parse(readFileSync(join(appDirectory, "package.json"), "utf8"));
  const names = readdirSync(dist, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name);
  const candidates = releasesToPrune(names, Number(setting), version);
  if (candidates.length === 0) {
    console.log("prune-releases: no old artifacts to remove");
    return;
  }
  const apply = args[0] === "--apply";
  const sizeOf = apply ? verifiedUploads(dist, version, env.R2_ENDPOINT) : (file) => lstatSync(join(dist, file)).size;
  if (!apply) console.log("Local candidates before upload checks (preview only):");
  let bytes = 0;
  let count = 0;
  for (const file of candidates) {
    const size = sizeOf(file);
    if (apply && size === 0) {
      console.warn(`prune-releases: keeping ${file}, no matching upload`);
      continue;
    }
    if (apply) unlinkSync(join(dist, file));
    console.log(file);
    bytes += size;
    count++;
  }
  console.log(`prune-releases: ${count} files ${apply ? "removed" : "selected"} (${(bytes / 1024 ** 3).toFixed(1)} GiB)`);
}

if (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2), process.env);
  } catch (error) {
    console.error("prune-releases:", error.message);
    process.exitCode = 1;
  }
}
