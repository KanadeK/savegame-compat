import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { CompatError } from "./errors.js";
import { pathExists, stableStringify } from "./utils.js";

const starterConfig = {
  $schema: "./node_modules/savegame-compat/schema/savegame-compat.schema.json",
  formatVersion: 1,
  project: "My Game",
  currentVersion: 1,
  versionPath: "/saveVersion",
  fixturesDir: "fixtures",
  schemas: {
    1: "schemas/v1.schema.json"
  },
  migrations: [],
  invariants: [
    {
      id: "player-id-present",
      check: "exists",
      path: "/player/id"
    }
  ]
};

const starterSchema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  title: "My Game save v1",
  type: "object",
  required: ["saveVersion", "player"],
  properties: {
    saveVersion: { const: 1 },
    player: {
      type: "object",
      required: ["id", "level"],
      properties: {
        id: { type: "string", minLength: 1 },
        level: { type: "integer", minimum: 1 }
      },
      additionalProperties: true
    }
  },
  additionalProperties: true
};

const starterFixture = {
  saveVersion: 1,
  player: {
    id: "player-001",
    level: 1
  }
};

export async function initProject(directory, { force = false } = {}) {
  const root = path.resolve(directory);
  const files = [
    ["savegame.config.json", starterConfig],
    [path.join("schemas", "v1.schema.json"), starterSchema],
    [path.join("fixtures", "v1.json"), starterFixture]
  ];

  for (const [relative] of files) {
    const target = path.join(root, relative);
    if (!force && (await pathExists(target))) {
      throw new CompatError(
        "INIT_TARGET_EXISTS",
        `Refusing to overwrite existing starter file: ${target}`,
        { target }
      );
    }
  }

  for (const [relative, contents] of files) {
    const target = path.join(root, relative);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, `${stableStringify(contents, 2)}\n`, "utf8");
  }
  return files.map(([relative]) => path.join(root, relative));
}
