import assert from "node:assert/strict";
import test from "node:test";
import { applyOperations } from "../src/operations.js";

test("applyOperations performs add, replace, move, copy, and remove", () => {
  const input = {
    player: { gold: 10, name: "Mira" },
    retired: true
  };
  const output = applyOperations(input, {
    formatVersion: 1,
    operations: [
      { op: "default", path: "/economy", value: {} },
      { op: "move", from: "/player/gold", path: "/economy/credits" },
      { op: "copy", from: "/player/name", path: "/profileName" },
      { op: "replace", path: "/player/name", value: "Nova" },
      { op: "remove", path: "/retired" },
      { op: "add", path: "/ready", value: true }
    ]
  });
  assert.deepEqual(output, {
    player: { name: "Nova" },
    economy: { credits: 10 },
    profileName: "Mira",
    ready: true
  });
  assert.equal(input.player.gold, 10);
});

test("applyOperations maps every object in an array", () => {
  const output = applyOperations(
    { items: [{ qty: "2" }, { qty: "3" }] },
    {
      formatVersion: 1,
      operations: [
        {
          op: "map-array",
          path: "/items",
          operations: [
            { op: "move", from: "/qty", path: "/count" },
            { op: "coerce", path: "/count", to: "integer" },
            { op: "default", path: "/favorite", value: false }
          ]
        }
      ]
    }
  );
  assert.deepEqual(output.items, [
    { count: 2, favorite: false },
    { count: 3, favorite: false }
  ]);
});

test("applyOperations enforces assertion preconditions", () => {
  assert.throws(
    () =>
      applyOperations(
        {},
        {
          formatVersion: 1,
          operations: [{ op: "assert", path: "/gold", exists: true }]
        }
      ),
    (error) =>
      error.code === "MIGRATION_ASSERTION_FAILED" &&
      error.details.operationIndex === 0
  );
});

test("applyOperations maps values and uses an explicit fallback", () => {
  const migration = {
    formatVersion: 1,
    operations: [
      {
        op: "map",
        path: "/difficulty",
        values: { story: "relaxed", hard: "veteran" },
        fallback: "normal"
      }
    ]
  };
  assert.equal(applyOperations({ difficulty: "hard" }, migration).difficulty, "veteran");
  assert.equal(
    applyOperations({ difficulty: "unknown" }, migration).difficulty,
    "normal"
  );
});

test("applyOperations handles numeric transforms and deep merge", () => {
  const output = applyOperations(
    { score: 4, settings: { audio: { music: 0.5 } } },
    {
      formatVersion: 1,
      operations: [
        { op: "increment", path: "/score", value: 1 },
        { op: "multiply", path: "/score", value: 2 },
        {
          op: "merge",
          path: "/settings",
          value: { audio: { effects: 0.8 }, assists: { aim: true } }
        }
      ]
    }
  );
  assert.equal(output.score, 10);
  assert.deepEqual(output.settings, {
    audio: { music: 0.5, effects: 0.8 },
    assists: { aim: true }
  });
});

test("applyOperations rejects unknown operations", () => {
  assert.throws(
    () =>
      applyOperations(
        {},
        { formatVersion: 1, operations: [{ op: "teleport", path: "/x" }] }
      ),
    (error) => error.code === "UNKNOWN_MIGRATION_OPERATION"
  );
});

test("applyOperations rejects invalid migration envelopes", () => {
  assert.throws(
    () => applyOperations({}, { formatVersion: 2, operations: [] }),
    (error) => error.code === "INVALID_MIGRATION_FILE"
  );
});

test("applyOperations blocks prototype-polluting merge keys", () => {
  const malicious = JSON.parse('{"__proto__":{"polluted":true}}');
  assert.throws(
    () =>
      applyOperations(
        { settings: {} },
        {
          formatVersion: 1,
          operations: [{ op: "merge", path: "/settings", value: malicious }]
        }
      ),
    (error) => error.code === "UNSAFE_OBJECT_KEY"
  );
  assert.equal({}.polluted, undefined);
});
