import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ROOT } from "./lib.mjs";

const packageJson = JSON.parse(await readFile(path.join(ROOT, "package.json"), "utf8"));
const expected = `v${packageJson.version}`;
const actual = process.env.GITHUB_REF_NAME ?? process.argv[2];
assert.ok(actual, "Provide a tag as GITHUB_REF_NAME or argv[2].");
assert.equal(actual, expected, `tag ${actual} does not match package version ${expected}`);
process.stdout.write(`Tag ${actual} matches package version.\n`);
