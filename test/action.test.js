import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runAction } from "../src/action.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("runAction writes reports, outputs, and a step summary", async () => {
  const temporary = await mkdtemp(path.join(os.tmpdir(), "savegame-compat-action-"));
  try {
    const summary = path.join(temporary, "summary.md");
    const output = path.join(temporary, "output.txt");
    const report = await runAction({
      INPUT_CONFIG: path.join(
        root,
        "examples",
        "skyfarer",
        "savegame.config.json"
      ),
      INPUT_JSON_REPORT: path.join(temporary, "report.json"),
      INPUT_HTML_REPORT: path.join(temporary, "report.html"),
      GITHUB_STEP_SUMMARY: summary,
      GITHUB_OUTPUT: output
    });
    assert.equal(report.ok, true);
    assert.match(await readFile(summary, "utf8"), /Save compatibility/);
    assert.match(await readFile(output, "utf8"), /ok=true/);
    assert.match(await readFile(path.join(temporary, "report.html"), "utf8"), /Skyfarer/);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});
