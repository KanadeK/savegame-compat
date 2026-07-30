import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  ROOT,
  fileSize,
  runNpm,
  sha256File,
  walkFiles
} from "./lib.mjs";
import { createDeterministicZip } from "./zip.mjs";

const packageJson = JSON.parse(await readFile(path.join(ROOT, "package.json"), "utf8"));
const artifacts = path.join(ROOT, "artifacts");
await rm(artifacts, { recursive: true, force: true });
await mkdir(artifacts, { recursive: true });

const packed = runNpm(
  ["pack", "--pack-destination", artifacts, "--json"],
  { capture: true }
);
const packResult = JSON.parse(packed.stdout);
if (!Array.isArray(packResult) || !packResult[0]?.filename) {
  throw new Error(`npm pack returned an unexpected result: ${packed.stdout}`);
}
const npmArchive = path.join(artifacts, packResult[0].filename);
const releaseArchive = path.join(
  artifacts,
  `savegame-compat-v${packageJson.version}.tgz`
);
await rename(npmArchive, releaseArchive);

const exampleRoot = path.join(ROOT, "examples", "skyfarer");
const exampleFiles = await walkFiles(exampleRoot);
const exampleArchive = path.join(
  artifacts,
  `savegame-compat-skyfarer-example-v${packageJson.version}.zip`
);
await createDeterministicZip(
  exampleArchive,
  exampleFiles.map((file) => ({
    file,
    name: path.join("skyfarer", path.relative(exampleRoot, file))
  }))
);

const releaseFiles = [releaseArchive, exampleArchive];
const manifest = {
  formatVersion: 1,
  project: packageJson.name,
  version: packageJson.version,
  artifacts: []
};
for (const file of releaseFiles) {
  manifest.artifacts.push({
    file: path.basename(file),
    bytes: await fileSize(file),
    sha256: await sha256File(file)
  });
}
manifest.artifacts.sort((left, right) => left.file.localeCompare(right.file));

await writeFile(
  path.join(artifacts, "release-manifest.json"),
  `${JSON.stringify(manifest, null, 2)}\n`,
  "utf8"
);
await writeFile(
  path.join(artifacts, "SHA256SUMS.txt"),
  `${manifest.artifacts
    .map(({ sha256, file }) => `${sha256}  ${file}`)
    .join("\n")}\n`,
  "utf8"
);
process.stdout.write(
  `Packaged ${manifest.artifacts.length} release artifacts for v${packageJson.version}.\n`
);
