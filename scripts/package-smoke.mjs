import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ROOT, runNode, runNpm, sha256File } from "./lib.mjs";

const artifacts = path.join(ROOT, "artifacts");
const manifest = JSON.parse(
  await readFile(path.join(artifacts, "release-manifest.json"), "utf8")
);
for (const artifact of manifest.artifacts) {
  assert.equal(
    await sha256File(path.join(artifacts, artifact.file)),
    artifact.sha256,
    `checksum mismatch for ${artifact.file}`
  );
}

const entries = await readdir(artifacts);
const archiveName = entries.find((entry) => /^savegame-compat-v.*\.tgz$/u.test(entry));
assert.ok(archiveName, "npm release archive is missing");
const temporary = await mkdtemp(path.join(os.tmpdir(), "savegame-compat-package-"));

try {
  await writeFile(
    path.join(temporary, "package.json"),
    '{"name":"package-smoke","private":true}\n',
    "utf8"
  );
  runNpm(
    [
      "install",
      path.join(artifacts, archiveName),
      "--ignore-scripts",
      "--no-audit",
      "--no-fund"
    ],
    { cwd: temporary, capture: true }
  );
  const installed = path.join(temporary, "node_modules", "savegame-compat");
  const result = runNode(
    [
      path.join(installed, "bin", "savegame-compat.js"),
      "verify",
      "--config",
      path.join(installed, "examples", "skyfarer", "savegame.config.json")
    ],
    { cwd: temporary, capture: true }
  );
  assert.match(result.stdout, /3\/3 fixtures compatible/);
  assert.equal(
    JSON.parse(await readFile(path.join(installed, "package.json"), "utf8")).version,
    manifest.version
  );
  assert.ok(
    await readFile(path.join(installed, "action.yml"), "utf8"),
    "action metadata is missing from the package"
  );
  process.stdout.write(
    `Package smoke passed for savegame-compat v${manifest.version}.\n`
  );
} finally {
  await rm(temporary, { recursive: true, force: true });
}
