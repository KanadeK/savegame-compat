import assert from "node:assert/strict";
import test from "node:test";
import {
  addAt,
  copyAt,
  getAt,
  hasAt,
  moveAt,
  parsePointer,
  removeAt,
  replaceAt
} from "../src/json-pointer.js";

test("parsePointer decodes RFC 6901 escapes", () => {
  assert.deepEqual(parsePointer("/a~1b/m~0n"), ["a/b", "m~n"]);
});

test("getAt supports the root and nested values", () => {
  const document = { player: { level: 3 } };
  assert.equal(getAt(document, ""), document);
  assert.equal(getAt(document, "/player/level"), 3);
  assert.equal(hasAt(document, "/player/missing"), false);
});

test("addAt can create missing object parents", () => {
  const document = {};
  addAt(document, "/profile/settings/music", true, { createParents: true });
  assert.deepEqual(document, { profile: { settings: { music: true } } });
});

test("addAt appends to arrays with dash", () => {
  const document = { inventory: ["map"] };
  addAt(document, "/inventory/-", "key");
  assert.deepEqual(document.inventory, ["map", "key"]);
});

test("replaceAt rejects a missing target", () => {
  assert.throws(
    () => replaceAt({}, "/missing", 1),
    (error) => error.code === "POINTER_NOT_FOUND"
  );
});

test("removeAt returns and removes the selected value", () => {
  const document = { inventory: ["map", "key"] };
  assert.equal(removeAt(document, "/inventory/0"), "map");
  assert.deepEqual(document.inventory, ["key"]);
});

test("moveAt and copyAt clone values instead of aliasing", () => {
  const document = { source: { count: 2 }, target: {} };
  copyAt(document, "/source", "/target/copied");
  moveAt(document, "/source", "/target/moved");
  document.target.copied.count = 9;
  assert.equal(document.target.moved.count, 2);
  assert.equal(hasAt(document, "/source"), false);
});

test("prototype-polluting JSON Pointer segments are rejected", () => {
  assert.throws(
    () => addAt({}, "/__proto__/polluted", true, { createParents: true }),
    (error) => error.code === "UNSAFE_JSON_POINTER"
  );
  assert.equal({}.polluted, undefined);
});

test("invalid escapes and array indexes produce stable errors", () => {
  assert.throws(
    () => parsePointer("/bad~2escape"),
    (error) => error.code === "INVALID_JSON_POINTER"
  );
  assert.throws(
    () => getAt({ values: [] }, "/values/2"),
    (error) => error.code === "ARRAY_INDEX_OUT_OF_RANGE"
  );
  assert.equal(
    getAt({ values: [] }, "/values/2", { allowMissing: true }).description,
    "missing"
  );
});
