import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadProject } from "../src/config.js";
import {
  migrateSave,
  planMigrations,
  validateSaveVersion,
  verifyProject
} from "../src/migration.js";
import { readJson } from "../src/utils.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const exampleConfig = path.join(
  root,
  "examples",
  "skyfarer",
  "savegame.config.json"
);

test("planMigrations returns an ordered deterministic chain", () => {
  const migrations = [
    { from: 2, to: 3 },
    { from: 1, to: 2 }
  ];
  assert.deepEqual(
    planMigrations(migrations, 1, 3).map(({ from, to }) => [from, to]),
    [
      [1, 2],
      [2, 3]
    ]
  );
});

test("planMigrations rejects gaps and downgrades", () => {
  assert.throws(
    () => planMigrations([], 1, 2),
    (error) => error.code === "MIGRATION_GAP"
  );
  assert.throws(
    () => planMigrations([], 2, 1),
    (error) => error.code === "DOWNGRADE_UNSUPPORTED"
  );
});

test("loadProject discovers every Skyfarer fixture and schema", async () => {
  const project = await loadProject(exampleConfig);
  assert.equal(project.fixtures.length, 3);
  assert.equal(project.schemas.size, 3);
  assert.equal(project.migrations.length, 2);
});

test("verifyProject migrates all three save generations", async () => {
  const report = await verifyProject(await loadProject(exampleConfig));
  assert.equal(report.ok, true);
  assert.deepEqual(report.coverage.fixtureVersions, [1, 2, 3]);
  assert.equal(report.summary.migrationSteps, 3);
});

test("migrateSave preserves real v1 values through both steps", async () => {
  const project = await loadProject(exampleConfig);
  const original = await readJson(
    path.join(root, "examples", "skyfarer", "fixtures", "v1-veteran.json")
  );
  const result = await migrateSave(project, original);
  assert.equal(result.save.meta.saveFormat, 3);
  assert.equal(result.save.profile.playerId, "pilot-veteran-001");
  assert.equal(result.save.stats.level, 12);
  assert.equal(result.save.economy.credits, 1250);
  assert.deepEqual(
    result.save.inventory.map(({ id, count }) => [id, count]),
    [
      ["laser_mk1", 1],
      ["repair_kit", 4]
    ]
  );
  assert.equal(result.trace.length, 2);
});

test("migrateSave leaves a current valid fixture byte-semantically unchanged", async () => {
  const project = await loadProject(exampleConfig);
  const current = await readJson(
    path.join(root, "examples", "skyfarer", "fixtures", "v3-current.json")
  );
  const result = await migrateSave(project, current);
  assert.deepEqual(result.save, current);
  assert.equal(result.trace.length, 0);
  assert.equal(result.diff.total, 0);
});

test("validateSaveVersion exposes schema diagnostics", async () => {
  const project = await loadProject(exampleConfig);
  assert.throws(
    () =>
      validateSaveVersion(
        project,
        {
          meta: { saveFormat: 3 }
        },
        3
      ),
    (error) =>
      error.code === "SCHEMA_VALIDATION_FAILED" &&
      error.details.diagnostics.length > 0
  );
});

test("verifyProject detects a non-deterministic migration", async () => {
  const schemaV1 = {
    type: "object",
    required: ["version", "nonce"],
    properties: {
      version: { const: 1 },
      nonce: { type: "number" }
    }
  };
  const schemaV2 = {
    type: "object",
    required: ["version", "nonce"],
    properties: {
      version: { const: 2 },
      nonce: { type: "number" }
    }
  };
  const fixture = path.join(root, "test-fixtures", "random-v1.json");
  const migration = path.join(root, "test-fixtures", "random-migration.mjs");
  const report = await verifyProject({
    name: "Random",
    directory: here,
    currentVersion: 2,
    versionPath: "/version",
    fixtures: [{ absolute: fixture, relative: "random-v1.json" }],
    schemas: new Map([
      [1, { path: "v1", schema: schemaV1 }],
      [2, { path: "v2", schema: schemaV2 }]
    ]),
    migrations: [
      {
        from: 1,
        to: 2,
        file: migration,
        relativeFile: "random-migration.mjs",
        type: "module"
      }
    ],
    invariants: []
  });
  assert.equal(report.ok, false);
  assert.equal(report.fixtures[0].failures[0].code, "NON_DETERMINISTIC_MIGRATION");
});
