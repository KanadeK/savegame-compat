# savegame-compat v0.1.0

The first public release turns old JSON save files into an executable release
contract.

Highlights:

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
