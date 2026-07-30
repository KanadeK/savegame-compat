# Contributing

Bug reports, fixtures that expose a general migration failure, documentation
repairs, and focused feature proposals are welcome.

## Development

Requirements: Node.js 20 or newer and npm.

```bash
npm ci
npm run verify
```

The gate must stay network-free after installation and must preserve:

- real non-zero exits for invalid saves;
- validation after every migration edge;
- deterministic reports and release assets;
- no save-value leakage in HTML reports;
- no overwrite without explicit `--force`;
- no runtime dependencies.

## Pull requests

1. Add a regression test for behavior changes.
2. Add or update a runnable fixture when migration behavior changes.
3. Document new operation fields and repair steps.
4. Run `npm run verify`.
5. Keep commits free of secrets and unrelated generated files.

Do not add a migration feature that silently ignores an unsupported value. A
stable failure code is preferable to a plausible-looking corrupted save.

## Test layout

- `test/`: unit and integration tests using `node:test`.
- `test-fixtures/`: deliberately unsafe/nondeterministic inputs.
- `examples/skyfarer/`: healthy, distributable three-version example.
- `scripts/acceptance.mjs`: CLI success and required-failure behavior.
- `scripts/package-smoke.mjs`: clean installation from the release archive.
