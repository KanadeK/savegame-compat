import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { ROOT, runNode, sha256File } from "./lib.mjs";

const artifacts = path.join(ROOT, "artifacts");

async function artifactHashes() {
  const entries = (await readdir(artifacts))
    .filter((entry) => /\.(?:tgz|zip)$/u.test(entry))
    .sort();
  const hashes = {};
  for (const entry of entries) {
    hashes[entry] = await sha256File(path.join(artifacts, entry));
  }
  return hashes;
}

runNode(["scripts/package-release.mjs"]);
const first = await artifactHashes();
await new Promise((resolve) => setTimeout(resolve, 1250));
runNode(["scripts/package-release.mjs"]);
const second = await artifactHashes();
assert.deepEqual(
  second,
  first,
  "release archive hashes changed across deliberately separated builds"
);
process.stdout.write(
  `Reproducible packaging passed for ${Object.keys(first).length} archives.\n`
);
