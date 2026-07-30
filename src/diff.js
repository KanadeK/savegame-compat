import { deepEqual, isPlainObject, summarizeValue } from "./utils.js";

function pointerSegment(value) {
  return String(value).replaceAll("~", "~0").replaceAll("/", "~1");
}

function pushChange(changes, limit, change) {
  if (changes.length < limit) {
    changes.push(change);
  }
}

function visit(before, after, pointer, changes, limit, counter) {
  if (deepEqual(before, after)) {
    return;
  }
  counter.count += 1;

  if (Array.isArray(before) && Array.isArray(after)) {
    const maximum = Math.max(before.length, after.length);
    for (let index = 0; index < maximum; index += 1) {
      const child = `${pointer}/${index}`;
      if (index >= before.length) {
        pushChange(changes, limit, {
          path: child,
          kind: "added",
          after: summarizeValue(after[index])
        });
      } else if (index >= after.length) {
        pushChange(changes, limit, {
          path: child,
          kind: "removed",
          before: summarizeValue(before[index])
        });
      } else {
        visit(before[index], after[index], child, changes, limit, counter);
      }
    }
    return;
  }

  if (isPlainObject(before) && isPlainObject(after)) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    for (const key of [...keys].sort()) {
      const child = `${pointer}/${pointerSegment(key)}`;
      if (!Object.hasOwn(before, key)) {
        pushChange(changes, limit, {
          path: child,
          kind: "added",
          after: summarizeValue(after[key])
        });
      } else if (!Object.hasOwn(after, key)) {
        pushChange(changes, limit, {
          path: child,
          kind: "removed",
          before: summarizeValue(before[key])
        });
      } else {
        visit(before[key], after[key], child, changes, limit, counter);
      }
    }
    return;
  }

  pushChange(changes, limit, {
    path: pointer || "/",
    kind: "changed",
    before: summarizeValue(before),
    after: summarizeValue(after)
  });
}

export function diffJson(before, after, limit = 50) {
  const changes = [];
  const counter = { count: 0 };
  visit(before, after, "", changes, limit, counter);
  return {
    total: counter.count,
    truncated: counter.count > changes.length,
    changes
  };
}
