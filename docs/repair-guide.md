# Failure repair guide

The CLI prints a stable error code and returns a non-zero exit status. Generate
both reports before editing:

```bash
npx savegame-compat verify \
  --json artifacts/savegame-compat-report.json \
  --html artifacts/savegame-compat-report.html
```

## Repair sequence

1. Identify the first failing fixture and error code.
2. Validate its source version and route:

   ```bash
   npx savegame-compat inspect fixtures/failing-save.json
   ```

3. Never rewrite the old fixture into the new format. Preserve it as evidence.
4. Fix the schema only if the persisted contract intentionally changed. Fix the
   migration when valid old data is no longer handled.
5. Write a migrated copy outside the fixture directory:

   ```bash
   npx savegame-compat migrate fixtures/failing-save.json \
     --out /tmp/failing-save.repaired.json
   ```

6. Add a regression test for the exact failure.
7. Run `npx savegame-compat verify`, then `npm run verify`.

## Error codes

### `SCHEMA_VALIDATION_FAILED`

Read `details.diagnostics` in the JSON report. Each item has a JSON Pointer and
keyword-specific code.

- If the source fixture is invalid because it was hand-edited, restore the
  original captured data.
- If the source format genuinely allowed the value, repair that version's
  schema.
- If an intermediate/current value is invalid, repair the migration. Do not
  weaken the destination schema merely to hide a broken transform.

### `MIGRATION_GAP`

There is no deterministic forward route from a shipped version to
`currentVersion`.

- Add the missing edge.
- Confirm each `from` version has exactly one outgoing migration.
- Add a fixture for the newly represented version.

### `NON_DETERMINISTIC_MIGRATION`

The same fixture produced different stable JSON or SHA-256.

- Remove `Date.now()`, `new Date()`, `Math.random()`, network reads, and
  machine-specific state.
- Sort sets/maps or external key lists before writing arrays.
- Persist a stable sentinel such as `"legacy-import"` when no historical value
  exists.

### `INVARIANT_FAILED`

The output can match a schema and still lose player meaning.

- Compare the invariant's `before` and `after` paths.
- Repair the transform or mapping.
- Change/remove the invariant only when the game design deliberately changed
  the guarantee, and document that decision.

### `FIXTURE_VERSION_MISSING`

Commit at least one real, redacted JSON fixture for that format. Synthetic
fixtures are useful for edge cases but should not be the only evidence for a
shipped version.

### `POINTER_NOT_FOUND` / `MIGRATION_ASSERTION_FAILED`

The migration assumed a field that the fixture does not contain.

- If the field was optional, guard it with a separate migration design or use a
  default before reading it.
- If it was required, fix the source schema and investigate how the invalid save
  was created.

### `OUTPUT_EXISTS`

The CLI refuses to overwrite data.

- Choose a new `--out` path, or
- make a verified backup and pass `--force` explicitly.

Never use `--force` directly on a player's only save.

### `PATH_OUTSIDE_PROJECT`

Move schemas, migrations, and fixtures below the config directory. This
containment is intentional and prevents a repository config from reading
unrelated files.

### Packaging failure

Run:

```bash
npm ci
npm run package
npm run test:package
```

The scripts use a repository-local ignored npm cache, rebuild artifacts from
scratch, verify SHA-256, install the generated `.tgz` into a clean temporary
project, and rerun the packaged CLI. If the smoke fails, do not upload the
archive; repair the package file list or runtime path first.
