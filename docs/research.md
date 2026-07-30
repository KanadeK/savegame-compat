# Research and project differentiation

Research date: 2026-07-30.

The goal was not to make another save editor, backup GUI, engine serializer, or
game-feel workbench. The selected problem is a release-engineering gap:
reproducibly proving that committed old saves still migrate through the current
game's real data contract.

## Evidence of the pain

- A widely discussed r/gamedev post, ["I just lost 20% of my player base by
  updating my game"](https://www.reddit.com/r/gamedev/comments/ok01rs/), drew
  hundreds of votes and repeatedly identified save compatibility and ordered
  migrations as the missing safeguard.
- The r/gamedev discussion ["How do AAA studios make update-compatible save
  systems?"](https://www.reddit.com/r/gamedev/comments/11eg6bz/) recommends a
  separate integer save-format version and one migration per change.
- Another thread, ["How do you implement savegame version migration support,
  when you have lots of complex
  state?"](https://www.reddit.com/r/gamedev/comments/1abir3m/), describes the
  maintenance burden for long-running early-access games.

These are user reports and practitioner discussions, not proof that one tool can
prevent every game-specific compatibility failure. They do establish a recurring
problem worth automating.

## Competitor check

The [GitHub `savegame` topic](https://github.com/topics/savegame) listed 269
public repositories at research time. Its most-starred page was dominated by:

- game-specific save editors;
- console save converters;
- save backup/sync managers;
- Unity/Godot serialization systems.

Examples include
[SaveState](https://github.com/Matteo842/SaveState) for backup/restore and
[SaveGameFree](https://github.com/BayatGames/SaveGameFree) for Unity
serialization. Those are useful but solve different layers.

An anonymous GitHub repository API search for the exact phrase
`"savegame migration"` in name, description, and README returned only two
results, both unrelated game/mod repositories rather than a general migration
CI harness. Exact-name search for `savegame-compat` returned zero repositories.
Search results can change, so this is a dated discovery signal—not a permanent
claim of uniqueness.

Alternative concepts were rejected:

- Loot-table simulation has established libraries such as
  [loot-table-advanced](https://github.com/NimaiMalle/loot-table-advanced) and
  active commercial/free simulators.
- Dialogue graph tooling is already crowded by Unity and narrative-authoring
  systems.
- Save backup/editing is a strong category but already has mature,
  game-specific projects.

## Local portfolio overlap check

The local project inventory already contained game-feel tuning (JuiceBench),
network determinism/desync analysis (Desync Doctor and Desync Lens), shader
experimentation (Shader Scrapbook), Git learning games, and a complete Godot
game. `savegame-compat` does not reproduce those interaction models or domains.

## Why this can earn attention

Stars and views cannot be guaranteed. The project is structured to improve its
odds through:

- a high-cost failure with a memorable one-line promise;
- engine-neutral JSON contracts instead of one proprietary engine;
- a dependency-free GitHub Action, creating a low-friction adoption path;
- a complete three-generation executable example;
- privacy-preserving HTML evidence suitable for CI artifacts;
- direct failure codes and repair procedures;
- searchable topics: `gamedev`, `savegame`, `migration`,
  `backward-compatibility`, `unity`, `godot`, and `github-action`.

The most important growth loop is practical: a game repository commits one old
save per format, adds the Action, and gets a useful red/green result on every
pull request.
