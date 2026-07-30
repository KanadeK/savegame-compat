import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadProject } from "../src/config.js";
import { verifyProject } from "../src/migration.js";
import {
  renderHtmlReport,
  renderHumanReport
} from "../src/reporter.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const config = path.join(root, "examples", "skyfarer", "savegame.config.json");

test("renderHumanReport summarizes routes and steps", async () => {
  const text = renderHumanReport(await verifyProject(await loadProject(config)));
  assert.match(text, /PASS Skyfarer/);
  assert.match(text, /v1-veteran\.json\s+1->3\s+2 steps/);
});

test("renderHtmlReport is self-contained and does not leak fixture values", async () => {
  const html = renderHtmlReport(await verifyProject(await loadProject(config)));
  assert.match(html, /<!doctype html>/);
  assert.match(html, /All committed saves still load/);
  assert.match(html, /v1-veteran\.json/);
  assert.doesNotMatch(html, /Mira|pilot-veteran-001|1250/);
  assert.doesNotMatch(html, /<script/);
});
