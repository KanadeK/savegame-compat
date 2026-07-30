import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runCli } from "../src/cli.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const exampleConfig = path.join(
  root,
  "examples",
  "skyfarer",
  "savegame.config.json"
);
const v1Fixture = path.join(
  root,
  "examples",
  "skyfarer",
  "fixtures",
  "v1-veteran.json"
);

async function capture(arguments_, cwd = root) {
  let stdout = "";
  let stderr = "";
  const code = await runCli(arguments_, {
    cwd,
    stdout: (value) => {
      stdout += value;
    },
    stderr: (value) => {
      stderr += value;
    }
  });
  return { code, stdout, stderr };
}

test("runCli prints help and version", async () => {
  assert.match((await capture(["--help"])).stdout, /savegame-compat/);
  assert.equal((await capture(["--version"])).stdout.trim(), "0.1.0");
});

test("runCli verify returns a real compatibility report", async () => {
  const result = await capture(["verify", "--config", exampleConfig]);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /3\/3 fixtures compatible/);
  assert.equal(result.stderr, "");
});

test("runCli inspect emits a machine-readable migration plan", async () => {
  const result = await capture([
    "inspect",
    v1Fixture,
    "--config",
    exampleConfig,
    "--json"
  ]);
  assert.equal(result.code, 0);
  const inspection = JSON.parse(result.stdout);
  assert.equal(inspection.sourceVersion, 1);
  assert.equal(inspection.migrations.length, 2);
});

test("runCli migrate can stream the fully migrated save", async () => {
  const result = await capture([
    "migrate",
    v1Fixture,
    "--config",
    exampleConfig,
    "--stdout"
  ]);
  assert.equal(result.code, 0);
  const save = JSON.parse(result.stdout);
  assert.equal(save.meta.saveFormat, 3);
  assert.equal(save.profile.playerId, "pilot-veteran-001");
});

test("runCli refuses to overwrite a migrated save without --force", async () => {
  const temporary = await mkdtemp(path.join(os.tmpdir(), "savegame-compat-cli-"));
  try {
    const output = path.join(temporary, "output.json");
    await writeFile(output, "{}\n", "utf8");
    const result = await capture([
      "migrate",
      v1Fixture,
      "--config",
      exampleConfig,
      "--out",
      output
    ]);
    assert.equal(result.code, 1);
    assert.match(result.stderr, /OUTPUT_EXISTS/);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

test("runCli init creates a project that immediately verifies", async () => {
  const temporary = await mkdtemp(path.join(os.tmpdir(), "savegame-compat-init-"));
  try {
    const initialized = await capture(["init", temporary]);
    assert.equal(initialized.code, 0);
    const verified = await capture(["verify"], temporary);
    assert.equal(verified.code, 0);
    assert.match(verified.stdout, /1\/1 fixtures compatible/);
    assert.match(
      await readFile(path.join(temporary, "savegame.config.json"), "utf8"),
      /"currentVersion": 1/
    );
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

test("runCli returns usage code 2 for an unknown command", async () => {
  const result = await capture(["explode"]);
  assert.equal(result.code, 2);
  assert.match(result.stderr, /USAGE_ERROR/);
});
