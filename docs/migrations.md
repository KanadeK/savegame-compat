# Migrations

A migration edge converts exactly one configured source version to a newer
version. The engine—not the migration file—writes the destination version and
then validates the destination schema.

## Declarative migrations

Declarative `.json` files are the most auditable option:

```json
{
  "formatVersion": 1,
  "operations": [
    { "op": "assert", "path": "/wallet/gold", "exists": true },
    { "op": "default", "path": "/economy", "value": {} },
    { "op": "move", "from": "/wallet/gold", "path": "/economy/credits" },
    { "op": "remove", "path": "/wallet" }
  ]
}
```

Operations run in order against a deep clone.

| Operation | Fields | Behavior |
| --- | --- | --- |
| `add` | `path`, `value`; optional `createParents`, `replace` | Add/replace a cloned JSON value. |
| `replace` | `path`, `value` | Replace an existing value; missing paths fail. |
| `remove` | `path` | Remove an existing property or array item. |
| `move` | `from`, `path` | Move a cloned value and remove the source. |
| `copy` | `from`, `path` | Copy a cloned value. |
| `default` | `path`, `value` | Add only when the path is missing; parents are created. |
| `increment` | `path`, `value` | Add finite numbers. |
| `multiply` | `path`, `value` | Multiply finite numbers. |
| `coerce` | `path`, `to` | Strictly convert to `string`, `number`, `integer`, or `boolean`. |
| `map` | `path`, `values`; optional `fallback` | Replace an exact scalar through a mapping table. |
| `merge` | `path`, `value` | Deep-merge plain objects. |
| `assert` | `path`; `exists` and/or `equals` | Fail before destructive work if a precondition changed. |
| `map-array` | `path`, `operations` | Apply nested operations to each object/array entry. |

`map-array` paths are relative to each entry:

```json
{
  "op": "map-array",
  "path": "/inventory",
  "operations": [
    { "op": "move", "from": "/itemId", "path": "/id" },
    { "op": "move", "from": "/qty", "path": "/count" },
    { "op": "coerce", "path": "/favorite", "to": "boolean" }
  ]
}
```

Nested depth is capped at eight. Unsafe object keys and JSON Pointer segments
are rejected.

## JavaScript migrations

Use a trusted module when the reshape is not reasonably expressible as ordered
data operations:

```js
export function up(save, context) {
  save.profile = {
    playerId: save.player.id,
    displayName: save.player.name
  };
  delete save.player;
  return save;
}
```

`save` is a deep clone. A migration can mutate and return it, return another
plain JSON object, or return `undefined` to use the mutated clone. The function
may be async.

`context` is frozen and contains:

```js
{
  fromVersion: 2,
  toVersion: 3,
  projectDirectory: "/absolute/project/path"
}
```

Do not read the clock, random generator, network, machine-specific paths, or
mutable global state. Verification runs the module twice and fails with
`NON_DETERMINISTIC_MIGRATION` when results differ.

## Safe migration sequence

1. Add an assertion for fields whose absence would make the transform unsafe.
2. Create destination containers.
3. Copy/move and normalize data.
4. Only then remove legacy fields.
5. Let the engine write the destination version.
6. Validate the destination schema.
7. Check cross-version game invariants.

For a complex change, prefer several explicit save-format versions over one
opaque migration that tries to do everything.
