import { CompatError } from "./errors.js";
import { deepClone } from "./utils.js";

const FORBIDDEN_SEGMENTS = new Set(["__proto__", "prototype", "constructor"]);
export const MISSING = Symbol("missing");

function decodeSegment(segment, pointer) {
  if (/~(?![01])/u.test(segment)) {
    throw new CompatError(
      "INVALID_JSON_POINTER",
      `JSON Pointer contains an invalid escape: ${pointer}`,
      { pointer }
    );
  }
  const decoded = segment.replaceAll("~1", "/").replaceAll("~0", "~");
  if (FORBIDDEN_SEGMENTS.has(decoded)) {
    throw new CompatError(
      "UNSAFE_JSON_POINTER",
      `JSON Pointer contains a forbidden segment: ${decoded}`,
      { pointer, segment: decoded }
    );
  }
  return decoded;
}

export function parsePointer(pointer) {
  if (pointer === "") {
    return [];
  }
  if (typeof pointer !== "string" || !pointer.startsWith("/")) {
    throw new CompatError(
      "INVALID_JSON_POINTER",
      `JSON Pointer must be empty or begin with "/": ${String(pointer)}`,
      { pointer }
    );
  }
  return pointer
    .slice(1)
    .split("/")
    .map((segment) => decodeSegment(segment, pointer));
}

function arrayIndex(segment, length, { allowEnd = false } = {}) {
  if (segment === "-" && allowEnd) {
    return length;
  }
  if (!/^(0|[1-9]\d*)$/u.test(segment)) {
    throw new CompatError(
      "INVALID_ARRAY_INDEX",
      `Expected an array index but received "${segment}".`,
      { segment, length }
    );
  }
  const index = Number(segment);
  const upperBound = allowEnd ? length : length - 1;
  if (!Number.isSafeInteger(index) || index < 0 || index > upperBound) {
    throw new CompatError(
      "ARRAY_INDEX_OUT_OF_RANGE",
      `Array index ${segment} is outside the valid range.`,
      { segment, length, allowEnd }
    );
  }
  return index;
}

function childAt(container, segment, { allowMissing = false } = {}) {
  if (Array.isArray(container)) {
    if (/^(0|[1-9]\d*)$/u.test(segment)) {
      const candidate = Number(segment);
      if (
        allowMissing &&
        Number.isSafeInteger(candidate) &&
        candidate >= container.length
      ) {
        return MISSING;
      }
    }
    const index = arrayIndex(segment, container.length);
    return container[index];
  }
  if (container !== null && typeof container === "object") {
    return Object.hasOwn(container, segment) ? container[segment] : MISSING;
  }
  return MISSING;
}

export function getAt(document, pointer, { allowMissing = false } = {}) {
  const segments = parsePointer(pointer);
  let current = document;
  for (const segment of segments) {
    current = childAt(current, segment, { allowMissing });
    if (current === MISSING) {
      if (allowMissing) {
        return MISSING;
      }
      throw new CompatError(
        "POINTER_NOT_FOUND",
        `JSON Pointer does not exist: ${pointer}`,
        { pointer }
      );
    }
  }
  return current;
}

export function hasAt(document, pointer) {
  return getAt(document, pointer, { allowMissing: true }) !== MISSING;
}

function parentAt(document, pointer, { createParents = false } = {}) {
  const segments = parsePointer(pointer);
  if (segments.length === 0) {
    throw new CompatError(
      "ROOT_MUTATION_UNSUPPORTED",
      "Migration operations cannot replace the document root."
    );
  }

  const leaf = segments.at(-1);
  let current = document;
  for (const segment of segments.slice(0, -1)) {
    let child = childAt(current, segment);
    if (child === MISSING && createParents) {
      if (Array.isArray(current)) {
        const index = arrayIndex(segment, current.length, { allowEnd: true });
        child = {};
        if (index === current.length) {
          current.push(child);
        } else {
          current[index] = child;
        }
      } else if (current !== null && typeof current === "object") {
        child = {};
        current[segment] = child;
      }
    }

    if (child === MISSING) {
      throw new CompatError(
        "POINTER_PARENT_NOT_FOUND",
        `Parent path does not exist for JSON Pointer: ${pointer}`,
        { pointer, segment }
      );
    }
    if (child === null || typeof child !== "object") {
      throw new CompatError(
        "POINTER_PARENT_NOT_CONTAINER",
        `Parent path is not an object or array for JSON Pointer: ${pointer}`,
        { pointer, segment }
      );
    }
    current = child;
  }
  return { parent: current, leaf };
}

export function addAt(
  document,
  pointer,
  value,
  { createParents = false, replace = true } = {}
) {
  const { parent, leaf } = parentAt(document, pointer, { createParents });
  const cloned = deepClone(value);
  if (Array.isArray(parent)) {
    const index = arrayIndex(leaf, parent.length, { allowEnd: true });
    if (index === parent.length) {
      parent.push(cloned);
    } else if (replace) {
      parent[index] = cloned;
    } else {
      parent.splice(index, 0, cloned);
    }
    return;
  }

  if (!replace && Object.hasOwn(parent, leaf)) {
    throw new CompatError(
      "POINTER_ALREADY_EXISTS",
      `JSON Pointer already exists: ${pointer}`,
      { pointer }
    );
  }
  parent[leaf] = cloned;
}

export function replaceAt(document, pointer, value) {
  if (!hasAt(document, pointer)) {
    throw new CompatError(
      "POINTER_NOT_FOUND",
      `Cannot replace a missing JSON Pointer: ${pointer}`,
      { pointer }
    );
  }
  addAt(document, pointer, value, { replace: true });
}

export function removeAt(document, pointer) {
  const { parent, leaf } = parentAt(document, pointer);
  if (Array.isArray(parent)) {
    const index = arrayIndex(leaf, parent.length);
    return parent.splice(index, 1)[0];
  }
  if (!Object.hasOwn(parent, leaf)) {
    throw new CompatError(
      "POINTER_NOT_FOUND",
      `Cannot remove a missing JSON Pointer: ${pointer}`,
      { pointer }
    );
  }
  const value = parent[leaf];
  delete parent[leaf];
  return value;
}

export function copyAt(document, from, pointer) {
  addAt(document, pointer, getAt(document, from));
}

export function moveAt(document, from, pointer) {
  const value = deepClone(getAt(document, from));
  removeAt(document, from);
  addAt(document, pointer, value);
}
