# Configuration

The default config file is `savegame.config.json`. Pass another path with
`--config`.

## Fields

| Field | Meaning |
| --- | --- |
| `formatVersion` | Config format. Must be `1`. |
| `project` | Human-readable game name used in reports. |
| `currentVersion` | Positive integer for the newest save format. Keep this separate from the game version. |
| `versionPath` | Non-root JSON Pointer where each save stores its format version. |
| `fixturesDir` | Directory recursively containing committed `.json` saves. |
| `schemas` | Map from every integer version `1..currentVersion` to a schema file. |
| `migrations` | Forward edges with `from`, `to`, and a `.json`, `.js`, or `.mjs` file. |
| `invariants` | Game rules checked after migration. |

All referenced paths must remain inside the directory containing the config.
Symlinked directories are not traversed.

## Fixture coverage

At least one fixture is required for every configured version. A current fixture
proves the current serializer still matches the schema. Old fixtures prove the
full route from that version still works. Keep several fixtures per version when
optional systems, DLC, modes, or platform variants produce materially different
state.

Do not "update" an old fixture when the format changes. That erases the evidence
needed to reproduce compatibility.

## Invariants

Every invariant needs a unique `id` and a `check`.

| Check | Required fields | Meaning |
| --- | --- | --- |
| `exists` | `path` | Current save contains the path. |
| `equals` | `path`, `value` | Current value equals the configured JSON value. |
| `type` | `path`, `value` | Type is `null`, `array`, `object`, `integer`, `number`, `string`, or `boolean`. |
| `gte`, `lte` | `path`, `value` | Finite number obeys the bound. |
| `length-gte`, `length-lte` | `path`, `value` | String/array length obeys the bound. |
| `unique-by` | `path`, `key` | Every object in an array has a unique value at the relative `key` pointer. |
| `preserved` | `before`, `after` | Original and migrated JSON values are deeply equal. |
| `length-preserved` | `before`, `after` | Original and migrated string/array lengths match. |

Use `sourceVersions` to apply an invariant only to fixtures whose original
layout contains the referenced `before` path.

## Supported JSON Schema keywords

The built-in validator intentionally supports a useful, deterministic subset:

- boolean schemas;
- local `$ref` values beginning with `#/`;
- `type`, `const`, `enum`;
- `required`, `properties`, `additionalProperties`, `minProperties`,
  `maxProperties`;
- `items`, `minItems`, `maxItems`, `uniqueItems`;
- `minLength`, `maxLength`, `pattern`;
- `minimum`, `maximum`, `exclusiveMinimum`, `exclusiveMaximum`, `multipleOf`;
- `allOf`, `anyOf`, `oneOf`, `not`.

Metadata such as `$schema`, `$id`, `title`, and `description` is allowed and
ignored. Remote `$ref`, `format`, conditional schemas, unevaluated keywords, and
custom vocabularies are not implemented. If a project needs the full standard,
validate with its existing schema library in a trusted JavaScript migration or
a separate CI step as well; do not assume an unsupported keyword was enforced.

## Version design

Use a monotonically increasing integer for the save format:

```json
{
  "meta": {
    "saveFormat": 4
  }
}
```

Do not use the marketing/game version as the save format. Many game releases do
not change persisted data, and one game release may need more than one migration
during development.
