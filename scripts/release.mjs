// The CI's side of updates (.github/workflows/build.yml, src-tauri/src/update.rs).
//
//   node scripts/release.mjs conf <channel>                 the build's config override, as JSON
//   node scripts/release.mjs latest <channel> <dir> <tag>   latest.json for the files in <dir>
//
// <channel> is "stable" (a version tag), "rolling" (a push to main) or "none" (a build to try).
// A rolling build is numbered after the next version, 0.1.1-<run> while 0.1.0 is out, so that
// going back to stable never offers an older version. The number is all digits: the Windows
// installer (MSI) takes no letters there.
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const conf = JSON.parse(readFileSync(new URL("../src-tauri/tauri.conf.json", import.meta.url), "utf8"));

function version(channel) {
  if (channel !== "rolling") return conf.version;
  const [major, minor, patch] = conf.version.split(/[.-]/).map(Number);
  const run = process.env.GITHUB_RUN_NUMBER;
  if (!run) throw new Error("GITHUB_RUN_NUMBER is not set");
  return `${major}.${minor}.${patch + 1}-${run}`;
}

const [cmd, channel = "none", dir, tag] = process.argv.slice(2);

if (cmd === "conf") {
  const out = {};
  out.bundle = {};
  if (channel === "rolling") {
    out.version = version(channel);
    // RPM takes no "-" in a version: rolling builds leave the .rpm to the stable ones.
    out.bundle.targets = conf.bundle.targets.filter((t) => t !== "rpm");
  }
  // Without the signing key there are no .sig files and the build would fail to make them.
  if (process.env.TAURI_SIGNING_PRIVATE_KEY) out.bundle.createUpdaterArtifacts = true;
  console.log(JSON.stringify(out));
} else if (cmd === "latest") {
  // One folder per target, as the build job uploads them: saberi-<os>-<arch>/.
  const which = { linux: /\.AppImage$/, windows: /-setup\.exe$/, darwin: /\.app\.tar\.gz$/ };
  const platforms = {};
  for (const folder of readdirSync(dir)) {
    const target = folder.replace(/^saberi-/, "");
    const pattern = which[target.split("-")[0]];
    if (!pattern) continue;
    const file = readdirSync(join(dir, folder)).find((f) => pattern.test(f));
    if (!file || !existsSync(join(dir, folder, `${file}.sig`))) continue;
    platforms[target] = {
      signature: readFileSync(join(dir, folder, `${file}.sig`), "utf8").trim(),
      url: `https://github.com/${process.env.GITHUB_REPOSITORY}/releases/download/${tag}/${encodeURIComponent(file)}`,
    };
  }
  if (!Object.keys(platforms).length) {
    console.error("No signed packages: no latest.json (is the TAURI_SIGNING_PRIVATE_KEY secret set?)");
    process.exit(0);
  }
  const notes = (process.env.NOTES ?? "").trim().slice(0, 2000);
  console.log(JSON.stringify({ version: version(channel), notes, pub_date: new Date().toISOString(), platforms }, null, 2));
} else {
  console.error("usage: release.mjs conf <channel> | latest <channel> <dir> <tag>");
  process.exit(1);
}
