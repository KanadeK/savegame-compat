import { createHash } from "node:crypto";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { CompatError } from "./errors.js";

const UNSAFE_OBJECT_KEYS = new Set(["__proto__", "prototype", "constructor"]);

export function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function deepClone(value) {
  return structuredClone(value);
}

function normalizeForStableJson(value, seen) {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return value;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new CompatError(
        "NON_FINITE_NUMBER",
        "Save data cannot contain NaN or infinite numbers."
      );
    }
    return Object.is(value, -0) ? 0 : value;
  }

  if (typeof value !== "object") {
    throw new CompatError(
      "NON_JSON_VALUE",
      `Save data contains a non-JSON value of type ${typeof value}.`
    );
  }

  if (seen.has(value)) {
    throw new CompatError("CYCLIC_DATA", "Save data contains a cyclic reference.");
  }
  seen.add(value);

  let normalized;
  if (Array.isArray(value)) {
    normalized = value.map((entry) => normalizeForStableJson(entry, seen));
  } else {
    normalized = {};
    for (const key of Object.keys(value).sort()) {
      if (UNSAFE_OBJECT_KEYS.has(key)) {
        throw new CompatError(
          "UNSAFE_OBJECT_KEY",
          `Save data contains a forbidden object key: ${key}`,
          { key }
        );
      }
      const entry = value[key];
      if (entry === undefined) {
        throw new CompatError(
          "NON_JSON_VALUE",
          `Save data contains undefined at key "${key}".`
        );
      }
      normalized[key] = normalizeForStableJson(entry, seen);
    }
  }

  seen.delete(value);
  return normalized;
}

export function stableStringify(value, spacing = 0) {
  return JSON.stringify(normalizeForStableJson(value, new Set()), null, spacing);
}

export function deepEqual(left, right) {
  return stableStringify(left) === stableStringify(right);
}

export function digest(value) {
  return createHash("sha256").update(stableStringify(value)).digest("hex");
}

export async function readJson(filePath, label = "JSON file") {
  let source;
  try {
    source = await readFile(filePath, "utf8");
  } catch (error) {
    throw new CompatError(
      "FILE_READ_FAILED",
      `Could not read ${label}: ${filePath}`,
      { filePath, cause: error instanceof Error ? error.message : String(error) }
    );
  }

  try {
    return JSON.parse(source.replace(/^\uFEFF/, ""));
  } catch (error) {
    throw new CompatError(
      "INVALID_JSON",
      `${label} is not valid JSON: ${filePath}`,
      { filePath, cause: error instanceof Error ? error.message : String(error) }
    );
  }
}

export async function pathExists(filePath) {
  try {
    await stat(filePath);
    return true;
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return false;
    }
    throw error;
  }
}

export function resolveInside(baseDirectory, candidate, label = "path") {
  const base = path.resolve(baseDirectory);
  const resolved = path.resolve(base, candidate);
  const relative = path.relative(base, resolved);
  if (
    relative === ".." ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  ) {
    throw new CompatError(
      "PATH_OUTSIDE_PROJECT",
      `${label} must stay inside the project directory: ${candidate}`,
      { baseDirectory: base, candidate, resolved }
    );
  }
  return resolved;
}

export async function writeJsonAtomic(filePath, value, { force = false } = {}) {
  if (!force && (await pathExists(filePath))) {
    throw new CompatError(
      "OUTPUT_EXISTS",
      `Refusing to overwrite existing file: ${filePath}`,
      { filePath }
    );
  }

  const directory = path.dirname(filePath);
  await mkdir(directory, { recursive: true });
  const temporary = path.join(
    directory,
    `.${path.basename(filePath)}.${process.pid}.tmp`
  );
  await writeFile(temporary, `${stableStringify(value, 2)}\n`, "utf8");
  await rename(temporary, filePath);
}

export function toPosixPath(filePath) {
  return filePath.split(path.sep).join("/");
}

export function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function summarizeValue(value) {
  if (value === undefined) {
    return "missing";
  }
  if (value === null) {
    return "null";
  }
  if (Array.isArray(value)) {
    return `array(${value.length})`;
  }
  if (isPlainObject(value)) {
    return `object(${Object.keys(value).length})`;
  }
  if (typeof value === "string") {
    return `string(${value.length})`;
  }
  return `${typeof value}(${String(value)})`;
}
