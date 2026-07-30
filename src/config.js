import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { CompatError, invariant } from "./errors.js";
import { validateInvariantDefinitions } from "./invariants.js";
import { parsePointer } from "./json-pointer.js";
import { readJson, resolveInside, toPosixPath } from "./utils.js";

async function requireFile(filePath, label) {
  let information;
  try {
    information = await stat(filePath);
  } catch (error) {
    throw new CompatError(
      "PROJECT_FILE_MISSING",
      `${label} does not exist: ${filePath}`,
      { filePath, cause: error instanceof Error ? error.message : String(error) }
    );
  }
  if (!information.isFile()) {
    throw new CompatError(
      "PROJECT_FILE_NOT_FILE",
      `${label} must be a file: ${filePath}`,
      { filePath }
    );
  }
}

async function discoverJsonFiles(directory, root = directory) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    throw new CompatError(
      "FIXTURES_DIRECTORY_UNREADABLE",
      `Could not read fixtures directory: ${directory}`,
      { directory, cause: error instanceof Error ? error.message : String(error) }
    );
  }

  const files = [];
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await discoverJsonFiles(absolute, root)));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".json")) {
      files.push({
        absolute,
        relative: toPosixPath(path.relative(root, absolute))
      });
    }
  }
  return files;
}

function validateMigrationDescriptors(migrations, currentVersion) {
  invariant(
    Array.isArray(migrations),
    "INVALID_CONFIG",
    "Config migrations must be an array."
  );
  const outgoing = new Set();
  const edges = new Set();
  for (const descriptor of migrations) {
    invariant(
      descriptor &&
        Number.isInteger(descriptor.from) &&
        Number.isInteger(descriptor.to) &&
        descriptor.from > 0 &&
        descriptor.to > descriptor.from &&
        descriptor.to <= currentVersion &&
        typeof descriptor.file === "string" &&
        descriptor.file.trim() !== "",
      "INVALID_MIGRATION_DESCRIPTOR",
      "Each migration needs positive integer from/to versions and a file path.",
      { descriptor }
    );
    const edge = `${descriptor.from}->${descriptor.to}`;
    invariant(
      !edges.has(edge),
      "DUPLICATE_MIGRATION_EDGE",
      `Migration edge is duplicated: ${edge}`
    );
    invariant(
      !outgoing.has(descriptor.from),
      "AMBIGUOUS_MIGRATION_CHAIN",
      `Version ${descriptor.from} has more than one outgoing migration.`
    );
    edges.add(edge);
    outgoing.add(descriptor.from);
  }
}

export async function loadProject(configPath = "savegame.config.json", cwd = process.cwd()) {
  const absoluteConfig = path.resolve(cwd, configPath);
  const directory = path.dirname(absoluteConfig);
  const config = await readJson(absoluteConfig, "project config");

  invariant(
    config && config.formatVersion === 1,
    "INVALID_CONFIG",
    "Config must contain formatVersion: 1."
  );
  invariant(
    typeof config.project === "string" && config.project.trim() !== "",
    "INVALID_CONFIG",
    "Config project must be a non-empty string."
  );
  invariant(
    Number.isInteger(config.currentVersion) && config.currentVersion > 0,
    "INVALID_CONFIG",
    "Config currentVersion must be a positive integer."
  );
  invariant(
    typeof config.versionPath === "string" && config.versionPath !== "",
    "INVALID_CONFIG",
    "Config versionPath must be a non-root JSON Pointer."
  );
  parsePointer(config.versionPath);
  invariant(
    typeof config.fixturesDir === "string" && config.fixturesDir.trim() !== "",
    "INVALID_CONFIG",
    "Config fixturesDir must be a non-empty relative path."
  );
  invariant(
    config.schemas &&
      typeof config.schemas === "object" &&
      !Array.isArray(config.schemas),
    "INVALID_CONFIG",
    "Config schemas must map versions to schema files."
  );

  validateMigrationDescriptors(config.migrations ?? [], config.currentVersion);
  validateInvariantDefinitions(config.invariants ?? []);

  const schemas = new Map();
  for (let version = 1; version <= config.currentVersion; version += 1) {
    const configuredPath = config.schemas[String(version)];
    invariant(
      typeof configuredPath === "string" && configuredPath.trim() !== "",
      "SCHEMA_VERSION_MISSING",
      `Config must provide a schema for save version ${version}.`,
      { version }
    );
    const absolute = resolveInside(directory, configuredPath, `schema ${version}`);
    await requireFile(absolute, `Schema for version ${version}`);
    schemas.set(version, {
      path: absolute,
      schema: await readJson(absolute, `schema for version ${version}`)
    });
  }

  const migrations = [];
  for (const descriptor of config.migrations ?? []) {
    const absolute = resolveInside(
      directory,
      descriptor.file,
      `migration ${descriptor.from}->${descriptor.to}`
    );
    await requireFile(absolute, `Migration ${descriptor.from}->${descriptor.to}`);
    const extension = path.extname(absolute).toLowerCase();
    invariant(
      [".json", ".js", ".mjs"].includes(extension),
      "UNSUPPORTED_MIGRATION_FILE",
      `Migration files must use .json, .js, or .mjs: ${descriptor.file}`,
      { file: descriptor.file }
    );
    migrations.push({
      from: descriptor.from,
      to: descriptor.to,
      file: absolute,
      relativeFile: toPosixPath(path.relative(directory, absolute)),
      type: extension === ".json" ? "declarative" : "module"
    });
  }

  const fixturesDirectory = resolveInside(directory, config.fixturesDir, "fixturesDir");
  const fixtures = await discoverJsonFiles(fixturesDirectory);
  invariant(
    fixtures.length > 0,
    "NO_FIXTURES",
    `No .json save fixtures were found in ${config.fixturesDir}.`
  );

  return {
    configPath: absoluteConfig,
    directory,
    name: config.project,
    currentVersion: config.currentVersion,
    versionPath: config.versionPath,
    fixturesDirectory,
    fixtures,
    schemas,
    migrations,
    invariants: config.invariants ?? []
  };
}
