# Architecture

`savegame-compat` separates project loading, migration execution, validation,
reporting, and command handling so each layer can be tested without a shell or
network.

## Data flow

1. `src/config.js` resolves the project config, schemas, migrations, and JSON
   fixtures. Every referenced path must stay inside the config directory.
2. `src/migration.js` reads a fixture version, validates the source schema, and
   plans a deterministic forward-only chain.
3. Each `.json` migration is interpreted by `src/operations.js`; each trusted
   `.mjs`/`.js` migration exports `up(save, context)`.
4. The engine writes the target format version and validates the corresponding
   schema after every migration edge.
5. `src/invariants.js` compares the original and current saves for game rules a
   structural schema cannot prove.
6. Verification repeats the complete run and compares stable JSON plus SHA-256.
7. `src/reporter.js` emits a human summary and content-minimized JSON/HTML
   reports. The CLI returns exit 0 only when all fixtures and version coverage
   pass.

## Module map

| Module | Responsibility |
| --- | --- |
| `config.js` | Strict project discovery and path containment. |
| `json-pointer.js` | RFC 6901 addressing and prototype-pollution guards. |
| `operations.js` | Auditable declarative migration interpreter. |
| `schema.js` | Documented zero-dependency JSON Schema subset. |
| `migration.js` | Chain planning, per-step validation, determinism, coverage. |
| `invariants.js` | Cross-version preservation and current-state checks. |
| `diff.js` | Content-minimized structural change summaries. |
| `reporter.js` | Human, JSON, and self-contained HTML output. |
| `cli.js` | Testable command routing and stable exit codes. |
| `action.js` | Dependency-free GitHub Action entrypoint and job summary. |

## Determinism

Stable serialization sorts object keys, rejects non-finite/non-JSON values, and
normalizes negative zero. Verification executes every fixture twice in the same
process and compares both the SHA-256 digest and structured result. This catches
random/time-dependent migrations but cannot prove determinism across operating
systems when a user module reads platform-specific external state; CI matrices
remain useful for that case.

## Trust boundaries

- JSON save content is treated as untrusted data.
- JSON Pointer segments and merge keys reject `__proto__`, `prototype`, and
  `constructor`.
- Config-relative files cannot escape the project directory.
- Reports summarize types and counts rather than copying player values.
- Declarative migrations cannot execute code.
- JavaScript migrations are explicitly trusted repository code and have normal
  Node.js permissions.
- The tool makes no network calls.

## Why no database

Compatibility evidence belongs beside the schema and code that can break it.
Committed fixtures make a regression reproducible on a laptop, a pull request,
or an offline build without a hosted service or mutable test database.
