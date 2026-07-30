# CI and release integration

## Minimal CI

```yaml
name: Save compatibility
on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

jobs:
  saves:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: KanadeK/savegame-compat@v0.1.0
        with:
          config: savegame.config.json
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: savegame-compat-report
          path: artifacts/savegame-compat-report.*
```

Pin a release tag or full commit SHA. Do not use an unreviewed moving branch in
a production release gate.

## Local commands used by this repository

```bash
npm ci
npm run lint
npm test
npm run test:acceptance
npm run check:secrets
npm run package
npm run test:package
```

`npm run verify` runs all of them in order.

## Release artifacts

`npm run package` recreates `artifacts/` and writes:

- `savegame-compat-vX.Y.Z.tgz`;
- `savegame-compat-skyfarer-example-vX.Y.Z.zip`;
- `release-manifest.json`;
- `SHA256SUMS.txt`.

The ZIP uses fixed metadata and sorted file order. The npm archive and example
ZIP are checked by SHA-256. `npm run test:package` installs the `.tgz` in a clean
temporary project and runs the packaged example.

## Release workflow

The repository's `release.yml` runs the full verification on a `v*` tag, checks
that the tag equals `package.json`, and creates the GitHub Release using only the
built-in `GITHUB_TOKEN` and `gh`. A release is not considered complete until:

1. the public tag points to the intended commit;
2. CI, CodeQL, and the tag release workflow pass;
3. every asset downloads successfully;
4. downloaded hashes match `SHA256SUMS.txt`;
5. the GitHub contributor list contains only intended contributors.
