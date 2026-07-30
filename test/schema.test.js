import assert from "node:assert/strict";
import test from "node:test";
import { validateSchema } from "../src/schema.js";

test("validateSchema accepts a matching object", () => {
  const schema = {
    type: "object",
    required: ["level"],
    properties: {
      level: { type: "integer", minimum: 1 }
    },
    additionalProperties: false
  };
  assert.deepEqual(validateSchema({ level: 2 }, schema), []);
});

test("validateSchema reports required and additional properties", () => {
  const schema = {
    type: "object",
    required: ["id"],
    properties: { id: { type: "string" } },
    additionalProperties: false
  };
  const diagnostics = validateSchema({ extra: true }, schema);
  assert.deepEqual(
    diagnostics.map(({ code }) => code),
    ["SCHEMA_REQUIRED", "SCHEMA_ADDITIONAL_PROPERTY"]
  );
});

test("validateSchema resolves local references", () => {
  const schema = {
    $defs: {
      id: { type: "string", pattern: "^pilot-" }
    },
    type: "object",
    properties: {
      id: { $ref: "#/$defs/id" }
    }
  };
  assert.equal(validateSchema({ id: "pilot-1" }, schema).length, 0);
  assert.equal(validateSchema({ id: "npc-1" }, schema)[0].code, "SCHEMA_PATTERN");
});

test("validateSchema implements anyOf, oneOf, and not", () => {
  const schema = {
    allOf: [
      { anyOf: [{ type: "integer" }, { type: "string" }] },
      { oneOf: [{ type: "integer" }, { const: 4 }] },
      { not: { const: 9 } }
    ]
  };
  assert.equal(validateSchema(2, schema).length, 0);
  assert.equal(validateSchema(4, schema)[0].code, "SCHEMA_ONE_OF");
  assert.ok(validateSchema(9, schema).some(({ code }) => code === "SCHEMA_NOT"));
});

test("validateSchema checks numeric and string bounds", () => {
  const schema = {
    type: "object",
    properties: {
      name: { type: "string", minLength: 3, maxLength: 5 },
      credits: { type: "number", minimum: 0, maximum: 10, multipleOf: 2 }
    }
  };
  assert.equal(validateSchema({ name: "Nova", credits: 8 }, schema).length, 0);
  const codes = validateSchema({ name: "N", credits: 11 }, schema).map(
    ({ code }) => code
  );
  assert.ok(codes.includes("SCHEMA_MIN_LENGTH"));
  assert.ok(codes.includes("SCHEMA_MAXIMUM"));
  assert.ok(codes.includes("SCHEMA_MULTIPLE_OF"));
});

test("validateSchema checks array sizes and uniqueness", () => {
  const schema = {
    type: "array",
    minItems: 2,
    maxItems: 3,
    uniqueItems: true,
    items: { type: "integer" }
  };
  assert.equal(validateSchema([1, 2], schema).length, 0);
  assert.equal(validateSchema([1, 1], schema)[0].code, "SCHEMA_UNIQUE_ITEMS");
  assert.ok(
    validateSchema([1, 2, 3, 4], schema).some(
      ({ code }) => code === "SCHEMA_MAX_ITEMS"
    )
  );
});

test("validateSchema supports boolean schemas", () => {
  assert.deepEqual(validateSchema("anything", true), []);
  assert.equal(validateSchema("anything", false)[0].code, "SCHEMA_FALSE");
});
