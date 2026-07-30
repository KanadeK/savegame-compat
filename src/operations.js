import { CompatError, asCompatError, invariant } from "./errors.js";
import {
  MISSING,
  addAt,
  copyAt,
  getAt,
  hasAt,
  moveAt,
  removeAt,
  replaceAt
} from "./json-pointer.js";
import { deepClone, deepEqual, isPlainObject } from "./utils.js";

const UNSAFE_MERGE_KEYS = new Set(["__proto__", "prototype", "constructor"]);

function requirePointer(operation, key = "path") {
  invariant(
    typeof operation[key] === "string",
    "INVALID_MIGRATION_OPERATION",
    `Migration operation "${operation.op}" requires a string "${key}".`,
    { operation }
  );
  return operation[key];
}

function coerce(value, targetType) {
  switch (targetType) {
    case "string":
      if (value === null || typeof value === "object") {
        break;
      }
      return String(value);
    case "number": {
      const converted = typeof value === "number" ? value : Number(value);
      if (Number.isFinite(converted)) {
        return converted;
      }
      break;
    }
    case "integer": {
      const converted = typeof value === "number" ? value : Number(value);
      if (Number.isInteger(converted)) {
        return converted;
      }
      break;
    }
    case "boolean":
      if (value === true || value === false) {
        return value;
      }
      if (value === "true" || value === 1 || value === "1") {
        return true;
      }
      if (value === "false" || value === 0 || value === "0") {
        return false;
      }
      break;
    default:
      throw new CompatError(
        "INVALID_COERCE_TYPE",
        `Unsupported coerce target: ${String(targetType)}`,
        { targetType }
      );
  }
  throw new CompatError(
    "COERCE_FAILED",
    `Could not coerce ${typeof value} to ${targetType}.`,
    { valueType: typeof value, targetType }
  );
}

function deepMerge(target, source) {
  if (!isPlainObject(target) || !isPlainObject(source)) {
    return deepClone(source);
  }
  const result = deepClone(target);
  for (const [key, value] of Object.entries(source)) {
    if (UNSAFE_MERGE_KEYS.has(key)) {
      throw new CompatError(
        "UNSAFE_OBJECT_KEY",
        `Merge value contains a forbidden object key: ${key}`,
        { key }
      );
    }
    result[key] =
      isPlainObject(value) && isPlainObject(result[key])
        ? deepMerge(result[key], value)
        : deepClone(value);
  }
  return result;
}

function applyOne(document, operation, depth) {
  invariant(
    isPlainObject(operation) && typeof operation.op === "string",
    "INVALID_MIGRATION_OPERATION",
    "Each migration operation must be an object with an op string.",
    { operation }
  );

  switch (operation.op) {
    case "add":
      requirePointer(operation);
      invariant(
        Object.hasOwn(operation, "value"),
        "INVALID_MIGRATION_OPERATION",
        'Migration operation "add" requires a value.'
      );
      addAt(document, operation.path, operation.value, {
        createParents: operation.createParents === true,
        replace: operation.replace !== false
      });
      break;
    case "replace":
      requirePointer(operation);
      invariant(
        Object.hasOwn(operation, "value"),
        "INVALID_MIGRATION_OPERATION",
        'Migration operation "replace" requires a value.'
      );
      replaceAt(document, operation.path, operation.value);
      break;
    case "remove":
      removeAt(document, requirePointer(operation));
      break;
    case "move":
      moveAt(document, requirePointer(operation, "from"), requirePointer(operation));
      break;
    case "copy":
      copyAt(document, requirePointer(operation, "from"), requirePointer(operation));
      break;
    case "default":
      requirePointer(operation);
      invariant(
        Object.hasOwn(operation, "value"),
        "INVALID_MIGRATION_OPERATION",
        'Migration operation "default" requires a value.'
      );
      if (!hasAt(document, operation.path)) {
        addAt(document, operation.path, operation.value, { createParents: true });
      }
      break;
    case "increment": {
      const pointer = requirePointer(operation);
      const current = getAt(document, pointer);
      invariant(
        typeof current === "number" &&
          Number.isFinite(current) &&
          typeof operation.value === "number" &&
          Number.isFinite(operation.value),
        "INVALID_NUMERIC_OPERATION",
        'Migration operation "increment" requires finite numeric values.',
        { pointer, currentType: typeof current, increment: operation.value }
      );
      replaceAt(document, pointer, current + operation.value);
      break;
    }
    case "multiply": {
      const pointer = requirePointer(operation);
      const current = getAt(document, pointer);
      invariant(
        typeof current === "number" &&
          Number.isFinite(current) &&
          typeof operation.value === "number" &&
          Number.isFinite(operation.value),
        "INVALID_NUMERIC_OPERATION",
        'Migration operation "multiply" requires finite numeric values.',
        { pointer, currentType: typeof current, multiplier: operation.value }
      );
      replaceAt(document, pointer, current * operation.value);
      break;
    }
    case "coerce": {
      const pointer = requirePointer(operation);
      replaceAt(document, pointer, coerce(getAt(document, pointer), operation.to));
      break;
    }
    case "map": {
      const pointer = requirePointer(operation);
      invariant(
        isPlainObject(operation.values),
        "INVALID_MIGRATION_OPERATION",
        'Migration operation "map" requires a values object.'
      );
      const current = getAt(document, pointer);
      const key = String(current);
      if (Object.hasOwn(operation.values, key)) {
        replaceAt(document, pointer, operation.values[key]);
      } else if (Object.hasOwn(operation, "fallback")) {
        replaceAt(document, pointer, operation.fallback);
      } else {
        throw new CompatError(
          "MAP_VALUE_NOT_FOUND",
          `No mapped value exists for ${key} at ${pointer}.`,
          { pointer, key }
        );
      }
      break;
    }
    case "merge": {
      const pointer = requirePointer(operation);
      invariant(
        isPlainObject(operation.value),
        "INVALID_MIGRATION_OPERATION",
        'Migration operation "merge" requires an object value.'
      );
      const current = getAt(document, pointer, { allowMissing: true });
      if (current === MISSING) {
        addAt(document, pointer, operation.value, { createParents: true });
      } else {
        invariant(
          isPlainObject(current),
          "MERGE_TARGET_NOT_OBJECT",
          `Merge target must be an object: ${pointer}`,
          { pointer }
        );
        replaceAt(document, pointer, deepMerge(current, operation.value));
      }
      break;
    }
    case "assert": {
      const pointer = requirePointer(operation);
      const current = getAt(document, pointer, { allowMissing: true });
      if (operation.exists === true && current === MISSING) {
        throw new CompatError(
          "MIGRATION_ASSERTION_FAILED",
          `Expected path to exist before migration: ${pointer}`,
          { pointer }
        );
      }
      if (operation.exists === false && current !== MISSING) {
        throw new CompatError(
          "MIGRATION_ASSERTION_FAILED",
          `Expected path to be missing before migration: ${pointer}`,
          { pointer }
        );
      }
      if (Object.hasOwn(operation, "equals") && !deepEqual(current, operation.equals)) {
        throw new CompatError(
          "MIGRATION_ASSERTION_FAILED",
          `Value did not match the migration precondition at ${pointer}.`,
          { pointer }
        );
      }
      break;
    }
    case "map-array": {
      invariant(
        depth < 8,
        "MIGRATION_OPERATION_DEPTH",
        "Nested map-array operations exceed the maximum depth of 8."
      );
      const pointer = requirePointer(operation);
      const entries = getAt(document, pointer);
      invariant(
        Array.isArray(entries) && Array.isArray(operation.operations),
        "INVALID_MIGRATION_OPERATION",
        'Migration operation "map-array" requires an array target and operations array.',
        { pointer }
      );
      entries.forEach((entry, entryIndex) => {
        invariant(
          entry !== null && typeof entry === "object",
          "MAP_ARRAY_ENTRY_NOT_CONTAINER",
          `map-array entry ${entryIndex} at ${pointer} is not an object or array.`,
          { pointer, entryIndex }
        );
        operation.operations.forEach((nested, nestedIndex) => {
          try {
            applyOne(entry, nested, depth + 1);
          } catch (error) {
            const wrapped = asCompatError(error, "MIGRATION_OPERATION_FAILED");
            throw new CompatError(
              wrapped.code,
              `map-array entry ${entryIndex}, operation ${nestedIndex}: ${wrapped.message}`,
              { ...wrapped.details, pointer, entryIndex, nestedIndex }
            );
          }
        });
      });
      break;
    }
    default:
      throw new CompatError(
        "UNKNOWN_MIGRATION_OPERATION",
        `Unsupported migration operation: ${operation.op}`,
        { operation: operation.op }
      );
  }
}

export function applyOperations(input, migration) {
  invariant(
    isPlainObject(migration) &&
      migration.formatVersion === 1 &&
      Array.isArray(migration.operations),
    "INVALID_MIGRATION_FILE",
    "Declarative migration must contain formatVersion: 1 and an operations array."
  );

  const document = deepClone(input);
  migration.operations.forEach((operation, index) => {
    try {
      applyOne(document, operation, 0);
    } catch (error) {
      const wrapped = asCompatError(error, "MIGRATION_OPERATION_FAILED");
      throw new CompatError(
        wrapped.code,
        `Migration operation ${index} failed: ${wrapped.message}`,
        { ...wrapped.details, operationIndex: index }
      );
    }
  });
  return document;
}
