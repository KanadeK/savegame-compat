# savegame-compat v0.1.1

This maintenance release keeps the first public save-compatibility contract
intact while moving the repository's official GitHub Actions to their Node
24-based v6 runtimes.

Highlights:

- removes GitHub's Node 20 action-runtime deprecation warning;
- keeps the full Node 20, 22, and 24 test matrix for CLI compatibility;
- verify every committed save-format generation through the real migration
  chain;
- validate the schema after every edge, not only at the end;
- preserve player meaning with cross-version game invariants;
- detect random/time-dependent migrations by executing every fixture twice;
- run as a zero-dependency CLI or GitHub Action;
- inspect a complete three-generation Skyfarer example;
- download npm-compatible and example archives with SHA-256 checksums.

Quick proof:

```bash
node bin/savegame-compat.js verify \
  --config examples/skyfarer/savegame.config.json
```

See the README for installation, CI, limits, and the failure repair workflow.
