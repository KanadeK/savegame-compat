# Changelog

All notable changes use [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and semantic versioning.

## [0.1.1] - 2026-07-30

### Changed

- Upgraded the repository's official checkout and Node setup actions to v6,
  artifact upload to v7, and this Action's runtime to Node 24, removing
  GitHub's Node 20 action-runtime deprecation warnings.
- Updated installation and workflow examples to pin the warning-free v0.1.1
  release.

## [0.1.0] - 2026-07-30

### Added

- Zero-dependency CLI with `init`, `verify`, `inspect`, and `migrate`.
- Forward migration chains using declarative JSON operations or trusted
  JavaScript modules.
- Per-version JSON Schema validation and game-specific cross-version
  invariants.
- Double execution plus stable SHA-256 to detect nondeterministic migrations.
- Required fixture coverage for every configured save version.
- Human, JSON, and content-minimized self-contained HTML reports.
- Dependency-free GitHub Action with workflow summary and report outputs.
- Three-generation Skyfarer example with both migration types.
- Unit, integration, failure-path, packaging, checksum, and clean-install tests.
- Bilingual README, CI guidance, architecture, research, and repair manual.

[0.1.1]: https://github.com/KanadeK/savegame-compat/releases/tag/v0.1.1
[0.1.0]: https://github.com/KanadeK/savegame-compat/releases/tag/v0.1.0
