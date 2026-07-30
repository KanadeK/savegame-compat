import { CompatError } from "./errors.js";
import { deepEqual, isPlainObject, summarizeValue } from "./utils.js";

function pointerSegment(value) {
  return String(value).replaceAll("~", "~0").replaceAll("/", "~1");
}

function valueType(value) {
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

function matchesType(value, expected) {
  switch (expected) {
    case "null":
      return value === null;
    case "array":
      return Array.isArray(value);
    case "object":
      return isPlainObject(value);
    case "integer":
      return Number.isInteger(value);
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "string":
    case "boolean":
      return typeof value === expected;
    default:
      throw new CompatError(
        "UNSUPPORTED_SCHEMA_TYPE",
        `Unsupported JSON Schema type: ${expected}`,
        { expected }
      );
  }
}

function resolveReference(rootSchema, reference) {
  if (!reference.startsWith("#/")) {
    throw new CompatError(
      "UNSUPPORTED_SCHEMA_REFERENCE",
      `Only local JSON Schema references are supported: ${reference}`,
      { reference }
    );
  }
  let current = rootSchema;
  for (const encoded of reference.slice(2).split("/")) {
    const segment = encoded.replaceAll("~1", "/").replaceAll("~0", "~");
    if (!isPlainObject(current) || !Object.hasOwn(current, segment)) {
      throw new CompatError(
        "SCHEMA_REFERENCE_NOT_FOUND",
        `JSON Schema reference does not exist: ${reference}`,
        { reference }
      );
    }
    current = current[segment];
  }
  return current;
}

function diagnostic(code, path, message, expected, actual) {
  return {
    code,
    path,
    message,
    ...(expected === undefined ? {} : { expected }),
    ...(actual === undefined ? {} : { actual })
  };
}

function validateNode(value, schema, path, rootSchema, diagnostics) {
  if (typeof schema === "boolean") {
    if (!schema) {
      diagnostics.push(
        diagnostic("SCHEMA_FALSE", path, "Value is rejected by a false schema.")
      );
    }
    return;
  }
  if (!isPlainObject(schema)) {
    throw new CompatError(
      "INVALID_SCHEMA",
      `Schema at ${path || "/"} must be an object or boolean.`
    );
  }

  if (typeof schema.$ref === "string") {
    validateNode(value, resolveReference(rootSchema, schema.$ref), path, rootSchema, diagnostics);
    return;
  }

  if (schema.const !== undefined && !deepEqual(value, schema.const)) {
    diagnostics.push(
      diagnostic(
        "SCHEMA_CONST",
        path,
        "Value does not equal the required constant.",
        summarizeValue(schema.const),
        summarizeValue(value)
      )
    );
  }

  if (Array.isArray(schema.enum) && !schema.enum.some((entry) => deepEqual(entry, value))) {
    diagnostics.push(
      diagnostic(
        "SCHEMA_ENUM",
        path,
        "Value is not one of the allowed enum values.",
        schema.enum.map(summarizeValue),
        summarizeValue(value)
      )
    );
  }

  if (schema.type !== undefined) {
    const expectedTypes = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!expectedTypes.some((expected) => matchesType(value, expected))) {
      diagnostics.push(
        diagnostic(
          "SCHEMA_TYPE",
          path,
          `Expected ${expectedTypes.join(" or ")} but received ${valueType(value)}.`,
          expectedTypes,
          valueType(value)
        )
      );
      return;
    }
  }

  if (Array.isArray(schema.allOf)) {
    for (const child of schema.allOf) {
      validateNode(value, child, path, rootSchema, diagnostics);
    }
  }

  if (Array.isArray(schema.anyOf)) {
    const matches = schema.anyOf.some((child) => {
      const childDiagnostics = [];
      validateNode(value, child, path, rootSchema, childDiagnostics);
      return childDiagnostics.length === 0;
    });
    if (!matches) {
      diagnostics.push(
        diagnostic("SCHEMA_ANY_OF", path, "Value does not match any allowed schema.")
      );
    }
  }

  if (Array.isArray(schema.oneOf)) {
    const matches = schema.oneOf.filter((child) => {
      const childDiagnostics = [];
      validateNode(value, child, path, rootSchema, childDiagnostics);
      return childDiagnostics.length === 0;
    }).length;
    if (matches !== 1) {
      diagnostics.push(
        diagnostic(
          "SCHEMA_ONE_OF",
          path,
          `Value must match exactly one schema but matched ${matches}.`,
          1,
          matches
        )
      );
    }
  }

  if (schema.not !== undefined) {
    const childDiagnostics = [];
    validateNode(value, schema.not, path, rootSchema, childDiagnostics);
    if (childDiagnostics.length === 0) {
      diagnostics.push(
        diagnostic("SCHEMA_NOT", path, "Value matches a forbidden schema.")
      );
    }
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    const numericRules = [
      ["minimum", (actual, expected) => actual >= expected, ">="],
      ["maximum", (actual, expected) => actual <= expected, "<="],
      ["exclusiveMinimum", (actual, expected) => actual > expected, ">"],
      ["exclusiveMaximum", (actual, expected) => actual < expected, "<"]
    ];
    for (const [keyword, predicate, operator] of numericRules) {
      if (typeof schema[keyword] === "number" && !predicate(value, schema[keyword])) {
        diagnostics.push(
          diagnostic(
            `SCHEMA_${keyword.toUpperCase()}`,
            path,
            `Number must be ${operator} ${schema[keyword]}.`,
            schema[keyword],
            value
          )
        );
      }
    }
    if (
      typeof schema.multipleOf === "number" &&
      schema.multipleOf > 0 &&
      Math.abs(value / schema.multipleOf - Math.round(value / schema.multipleOf)) >
        Number.EPSILON * 10
    ) {
      diagnostics.push(
        diagnostic(
          "SCHEMA_MULTIPLE_OF",
          path,
          `Number must be a multiple of ${schema.multipleOf}.`,
          schema.multipleOf,
          value
        )
      );
    }
  }

  if (typeof value === "string") {
    if (Number.isInteger(schema.minLength) && value.length < schema.minLength) {
      diagnostics.push(
        diagnostic(
          "SCHEMA_MIN_LENGTH",
          path,
          `String must contain at least ${schema.minLength} characters.`,
          schema.minLength,
          value.length
        )
      );
    }
    if (Number.isInteger(schema.maxLength) && value.length > schema.maxLength) {
      diagnostics.push(
        diagnostic(
          "SCHEMA_MAX_LENGTH",
          path,
          `String must contain at most ${schema.maxLength} characters.`,
          schema.maxLength,
          value.length
        )
      );
    }
    if (typeof schema.pattern === "string") {
      let pattern;
      try {
        pattern = new RegExp(schema.pattern, "u");
      } catch (error) {
        throw new CompatError(
          "INVALID_SCHEMA_PATTERN",
          `Invalid JSON Schema pattern: ${schema.pattern}`,
          { cause: error instanceof Error ? error.message : String(error) }
        );
      }
      if (!pattern.test(value)) {
        diagnostics.push(
          diagnostic(
            "SCHEMA_PATTERN",
            path,
            "String does not match the required pattern.",
            schema.pattern,
            summarizeValue(value)
          )
        );
      }
    }
  }

  if (Array.isArray(value)) {
    if (Number.isInteger(schema.minItems) && value.length < schema.minItems) {
      diagnostics.push(
        diagnostic(
          "SCHEMA_MIN_ITEMS",
          path,
          `Array must contain at least ${schema.minItems} items.`,
          schema.minItems,
          value.length
        )
      );
    }
    if (Number.isInteger(schema.maxItems) && value.length > schema.maxItems) {
      diagnostics.push(
        diagnostic(
          "SCHEMA_MAX_ITEMS",
          path,
          `Array must contain at most ${schema.maxItems} items.`,
          schema.maxItems,
          value.length
        )
      );
    }
    if (schema.uniqueItems === true) {
      const duplicate = value.some((entry, index) =>
        value.slice(0, index).some((other) => deepEqual(entry, other))
      );
      if (duplicate) {
        diagnostics.push(
          diagnostic("SCHEMA_UNIQUE_ITEMS", path, "Array items must be unique.")
        );
      }
    }
    if (schema.items !== undefined) {
      value.forEach((entry, index) => {
        validateNode(
          entry,
          schema.items,
          `${path}/${index}`,
          rootSchema,
          diagnostics
        );
      });
    }
  }

  if (isPlainObject(value)) {
    const keys = Object.keys(value);
    if (Number.isInteger(schema.minProperties) && keys.length < schema.minProperties) {
      diagnostics.push(
        diagnostic(
          "SCHEMA_MIN_PROPERTIES",
          path,
          `Object must contain at least ${schema.minProperties} properties.`,
          schema.minProperties,
          keys.length
        )
      );
    }
    if (Number.isInteger(schema.maxProperties) && keys.length > schema.maxProperties) {
      diagnostics.push(
        diagnostic(
          "SCHEMA_MAX_PROPERTIES",
          path,
          `Object must contain at most ${schema.maxProperties} properties.`,
          schema.maxProperties,
          keys.length
        )
      );
    }

    if (Array.isArray(schema.required)) {
      for (const key of schema.required) {
        if (!Object.hasOwn(value, key)) {
          diagnostics.push(
            diagnostic(
              "SCHEMA_REQUIRED",
              `${path}/${pointerSegment(key)}`,
              `Required property is missing: ${key}`
            )
          );
        }
      }
    }

    const properties = isPlainObject(schema.properties) ? schema.properties : {};
    for (const [key, childSchema] of Object.entries(properties)) {
      if (Object.hasOwn(value, key)) {
        validateNode(
          value[key],
          childSchema,
          `${path}/${pointerSegment(key)}`,
          rootSchema,
          diagnostics
        );
      }
    }

    for (const key of keys) {
      if (Object.hasOwn(properties, key)) {
        continue;
      }
      if (schema.additionalProperties === false) {
        diagnostics.push(
          diagnostic(
            "SCHEMA_ADDITIONAL_PROPERTY",
            `${path}/${pointerSegment(key)}`,
            `Additional property is not allowed: ${key}`
          )
        );
      } else if (isPlainObject(schema.additionalProperties)) {
        validateNode(
          value[key],
          schema.additionalProperties,
          `${path}/${pointerSegment(key)}`,
          rootSchema,
          diagnostics
        );
      }
    }
  }
}

export function validateSchema(value, schema) {
  const diagnostics = [];
  validateNode(value, schema, "", schema, diagnostics);
  return diagnostics;
}
