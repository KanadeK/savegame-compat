import assert from "node:assert/strict";
import test from "node:test";
import {
  checkInvariants,
  validateInvariantDefinitions
} from "../src/invariants.js";

test("checkInvariants validates preservation, bounds, and uniqueness", () => {
  const original = { player: { id: "p1" }, items: [{ id: "a" }] };
  const migrated = {
    profile: { playerId: "p1" },
    credits: 0,
    items: [{ id: "a" }]
  };
  const failures = checkInvariants(
    original,
    migrated,
    [
      {
        id: "id",
        check: "preserved",
        before: "/player/id",
        after: "/profile/playerId"
      },
      { id: "credits", check: "gte", path: "/credits", value: 0 },
      { id: "items", check: "unique-by", path: "/items", key: "/id" }
    ],
    1
  );
  assert.deepEqual(failures, []);
});

test("checkInvariants returns actionable failures", () => {
  const failures = checkInvariants(
    { values: [1, 2] },
    { values: [{ id: "x" }, { id: "x" }], credits: -1 },
    [
      {
        id: "count",
        check: "length-preserved",
        before: "/values",
        after: "/values"
      },
      { id: "credits", check: "gte", path: "/credits", value: 0 },
      { id: "unique", check: "unique-by", path: "/values", key: "/id" }
    ],
    1
  );
  assert.deepEqual(
    failures.map(({ invariant }) => invariant),
    ["credits", "unique"]
  );
});

test("checkInvariants skips source-version-specific checks", () => {
  const failures = checkInvariants(
    {},
    {},
    [
      {
        id: "legacy-only",
        check: "exists",
        path: "/legacy",
        sourceVersions: [1]
      }
    ],
    2
  );
  assert.deepEqual(failures, []);
});

test("validateInvariantDefinitions rejects duplicate ids", () => {
  assert.throws(
    () =>
      validateInvariantDefinitions([
        { id: "same", check: "exists" },
        { id: "same", check: "gte" }
      ]),
    (error) => error.code === "DUPLICATE_INVARIANT"
  );
});

test("length-preserved reports non-measurable values without throwing", () => {
  const failures = checkInvariants(
    { state: { nested: true } },
    { state: { nested: true } },
    [
      {
        id: "object-length",
        check: "length-preserved",
        before: "/state",
        after: "/state"
      }
    ],
    1
  );
  assert.equal(failures[0].invariant, "object-length");
  assert.match(failures[0].message, /strings or arrays/);
});
