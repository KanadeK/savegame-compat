import { CompatError } from "./errors.js";
import { MISSING, getAt } from "./json-pointer.js";
import {
  deepEqual,
  isPlainObject,
  stableStringify,
  summarizeValue
} from "./utils.js";

function applies(invariant, sourceVersion) {
  return (
    !Array.isArray(invariant.sourceVersions) ||
    invariant.sourceVersions.includes(sourceVersion)
  );
}

function typeOf(value) {
  if (value === null) {
    return "null";
  }
  if (Array.isArray(value)) {
    return "array";
  }
  if (Number.isInteger(value)) {
    return "integer";
  }
  return typeof value;
}

function failure(invariant, message, details = {}) {
  return {
    code: "INVARIANT_FAILED",
    invariant: invariant.id,
    check: invariant.check,
    message,
    ...details
  };
}

export function validateInvariantDefinitions(invariants) {
  if (!Array.isArray(invariants)) {
    throw new CompatError(
      "INVALID_INVARIANTS",
      "Config invariants must be an array."
    );
  }
  const identifiers = new Set();
  for (const invariant of invariants) {
    if (
      !isPlainObject(invariant) ||
      typeof invariant.id !== "string" ||
      invariant.id.trim() === "" ||
      typeof invariant.check !== "string"
    ) {
      throw new CompatError(
        "INVALID_INVARIANT",
        "Every invariant needs a non-empty id and check string.",
        { invariant }
      );
    }
    if (identifiers.has(invariant.id)) {
      throw new CompatError(
        "DUPLICATE_INVARIANT",
        `Invariant id is duplicated: ${invariant.id}`
      );
    }
    identifiers.add(invariant.id);
  }
}

export function checkInvariants(
  original,
  migrated,
  invariants,
  sourceVersion
) {
  const failures = [];

  for (const invariant of invariants) {
    if (!applies(invariant, sourceVersion)) {
      continue;
    }

    if (invariant.check === "preserved" || invariant.check === "length-preserved") {
      const before = getAt(original, invariant.before, { allowMissing: true });
      const after = getAt(migrated, invariant.after, { allowMissing: true });
      if (before === MISSING || after === MISSING) {
        failures.push(
          failure(invariant, "Preservation path is missing.", {
            before: invariant.before,
            after: invariant.after
          })
        );
        continue;
      }
      if (
        invariant.check === "length-preserved" &&
        !(
          (typeof before === "string" || Array.isArray(before)) &&
          (typeof after === "string" || Array.isArray(after))
        )
      ) {
        failures.push(
          failure(invariant, "length-preserved requires strings or arrays.", {
            before: invariant.before,
            after: invariant.after,
            beforeSummary: summarizeValue(before),
            afterSummary: summarizeValue(after)
          })
        );
        continue;
      }
      const left =
        invariant.check === "length-preserved" ? before.length : before;
      const right =
        invariant.check === "length-preserved" ? after.length : after;
      if (!deepEqual(left, right)) {
        failures.push(
          failure(invariant, "Value was not preserved by the migration.", {
            before: invariant.before,
            after: invariant.after,
            beforeSummary: summarizeValue(left),
            afterSummary: summarizeValue(right)
          })
        );
      }
      continue;
    }

    const value = getAt(migrated, invariant.path, { allowMissing: true });
    switch (invariant.check) {
      case "exists":
        if (value === MISSING) {
          failures.push(failure(invariant, `Required path is missing: ${invariant.path}`));
        }
        break;
      case "equals":
        if (value === MISSING || !deepEqual(value, invariant.value)) {
          failures.push(
            failure(invariant, `Value does not equal the required value at ${invariant.path}.`, {
              actual: summarizeValue(value),
              expected: summarizeValue(invariant.value)
            })
          );
        }
        break;
      case "type":
        if (value === MISSING || typeOf(value) !== invariant.value) {
          failures.push(
            failure(invariant, `Value has the wrong type at ${invariant.path}.`, {
              actual: value === MISSING ? "missing" : typeOf(value),
              expected: invariant.value
            })
          );
        }
        break;
      case "gte":
      case "lte": {
        const validNumber = typeof value === "number" && Number.isFinite(value);
        const passes =
          validNumber &&
          (invariant.check === "gte"
            ? value >= invariant.value
            : value <= invariant.value);
        if (!passes) {
          failures.push(
            failure(invariant, `Numeric bound failed at ${invariant.path}.`, {
              actual: summarizeValue(value),
              expected: `${invariant.check} ${invariant.value}`
            })
          );
        }
        break;
      }
      case "length-gte":
      case "length-lte": {
        const length =
          value !== MISSING &&
          value !== null &&
          (typeof value === "string" || Array.isArray(value))
            ? value.length
            : undefined;
        const passes =
          Number.isInteger(length) &&
          (invariant.check === "length-gte"
            ? length >= invariant.value
            : length <= invariant.value);
        if (!passes) {
          failures.push(
            failure(invariant, `Length bound failed at ${invariant.path}.`, {
              actual: length ?? "not measurable",
              expected: `${invariant.check} ${invariant.value}`
            })
          );
        }
        break;
      }
      case "unique-by": {
        if (!Array.isArray(value) || typeof invariant.key !== "string") {
          failures.push(
            failure(invariant, `unique-by requires an array at ${invariant.path}.`)
          );
          break;
        }
        const seen = new Set();
        let duplicate = false;
        for (const entry of value) {
          const key = getAt(entry, invariant.key, { allowMissing: true });
          const serialized = key === MISSING ? "missing" : stableStringify(key);
          if (key === MISSING || seen.has(serialized)) {
            duplicate = true;
            break;
          }
          seen.add(serialized);
        }
        if (duplicate) {
          failures.push(
            failure(
              invariant,
              `Array contains a missing or duplicate key at ${invariant.path}.`,
              { key: invariant.key }
            )
          );
        }
        break;
      }
      default:
        throw new CompatError(
          "UNKNOWN_INVARIANT_CHECK",
          `Unsupported invariant check: ${invariant.check}`,
          { invariant: invariant.id, check: invariant.check }
        );
    }
  }

  return failures;
}
