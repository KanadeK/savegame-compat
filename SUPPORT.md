# Support

Use:

- [GitHub Issues](https://github.com/KanadeK/savegame-compat/issues) for
  reproducible bugs and focused feature requests;
- [GitHub Discussions](https://github.com/KanadeK/savegame-compat/discussions)
  for migration design questions;
- [Security Advisories](https://github.com/KanadeK/savegame-compat/security/advisories/new)
  for vulnerabilities.

Before filing a bug, run:

```bash
npx savegame-compat verify \
  --json artifacts/savegame-compat-report.json \
  --html artifacts/savegame-compat-report.html
```

Attach a minimal synthetic fixture and the JSON report. Do not attach real
player IDs, names, inventory, cloud identifiers, tokens, or proprietary data.
