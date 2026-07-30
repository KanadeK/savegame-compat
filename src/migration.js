import { pathToFileURL } from "node:url";
import { CompatError, asCompatError, invariant } from "./errors.js";
import { checkInvariants } from "./invariants.js";
import { addAt, getAt, hasAt, replaceAt } from "./json-pointer.js";
import { applyOperations } from "./operations.js";
import { validateSchema } from "./schema.js";
import {
  deepClone,
  deepEqual,
  digest,
  isPlainObject,
  readJson,
  toPosixPath
} from "./utils.js";
import { diffJson } from "./diff.js";
import { VERSION } from "./version.js";

const moduleCache = new Map();
const declarativeCache = new Map();

export function getSaveVersion(save, versionPath) {
  const version = getAt(save, versionPath);
  if (!Number.isInteger(version) || version <= 0) {
    throw new CompatError(
      "INVALID_SAVE_VERSION",
      `Save version at ${versionPath} must be a positive integer.`,
      { versionPath, actual: version }
    );
  }
  return version;
}

function setSaveVersion(save, versionPath, version) {
  if (hasAt(save, versionPath)) {
    replaceAt(save, versionPath, version);
  } else {
    addAt(save, versionPath, version, { createParents: true });
  }
}

export function planMigrations(migrations, sourceVersion, targetVersion) {
  invariant(
    Number.isInteger(sourceVersion) &&
      Number.isInteger(targetVersion) &&
      sourceVersion > 0 &&
      targetVersion > 0,
    "INVALID_MIGRATION_TARGET",
    "Source and target versions must be positive integers."
  );
  if (sourceVersion === targetVersion) {
    return [];
  }
  if (sourceVersion > targetVersion) {
    throw new CompatError(
      "DOWNGRADE_UNSUPPORTED",
      `Downgrading save version ${sourceVersion} to ${targetVersion} is not supported.`,
      { sourceVersion, targetVersion }
    );
  }

  const bySource = new Map(migrations.map((migration) => [migration.from, migration]));
  const plan = [];
  let current = sourceVersion;
  const visited = new Set();
  while (current < targetVersion) {
    if (visited.has(current)) {
      throw new CompatError(
        "MIGRATION_CYCLE",
        `Migration chain contains a cycle at version ${current}.`
      );
    }
    visited.add(current);
    const next = bySource.get(current);
    if (!next || next.to > targetVersion) {
      throw new CompatError(
        "MIGRATION_GAP",
        `No migration path exists from version ${current} to ${targetVersion}.`,
        { sourceVersion, current, targetVersion }
      );
    }
    plan.push(next);
    current = next.to;
  }
  if (current !== targetVersion) {
    throw new CompatError(
      "MIGRATION_GAP",
      `Migration chain ended at version ${current}, not ${targetVersion}.`,
      { sourceVersion, current, targetVersion }
    );
  }
  return plan;
}

export function validateSaveVersion(project, save, version) {
  const entry = project.schemas.get(version);
  if (!entry) {
    throw new CompatError(
      "SCHEMA_VERSION_MISSING",
      `No schema is configured for save version ${version}.`,
      { version }
    );
  }
  const diagnostics = validateSchema(save, entry.schema);
  if (diagnostics.length > 0) {
    throw new CompatError(
      "SCHEMA_VALIDATION_FAILED",
      `Save does not match the version ${version} schema (${diagnostics.length} issue${
        diagnostics.length === 1 ? "" : "s"
      }).`,
      { version, schema: entry.path, diagnostics }
    );
  }
  return diagnostics;
}

async function runMigrationFile(save, descriptor, project) {
  if (descriptor.type === "declarative") {
    let migration = declarativeCache.get(descriptor.file);
    if (!migration) {
      migration = await readJson(
        descriptor.file,
        `migration ${descriptor.from}->${descriptor.to}`
      );
      declarativeCache.set(descriptor.file, migration);
    }
    return applyOperations(save, migration);
  }

  let module = moduleCache.get(descriptor.file);
  if (!module) {
    module = await import(pathToFileURL(descriptor.file).href);
    moduleCache.set(descriptor.file, module);
  }
  invariant(
    typeof module.up === "function",
    "INVALID_MIGRATION_MODULE",
    `Migration module must export an up(save, context) function: ${descriptor.relativeFile}`,
    { file: descriptor.file }
  );

  const input = deepClone(save);
  const context = Object.freeze({
    fromVersion: descriptor.from,
    toVersion: descriptor.to,
    projectDirectory: project.directory
  });
  const returned = await module.up(input, context);
  const result = returned === undefined ? input : returned;
  invariant(
    isPlainObject(result),
    "INVALID_MIGRATION_RESULT",
    `Migration ${descriptor.from}->${descriptor.to} must return a JSON object.`,
    { file: descriptor.relativeFile }
  );
  return deepClone(result);
}

export async function migrateSave(
  project,
  original,
  { targetVersion = project.currentVersion } = {}
) {
  invariant(
    isPlainObject(original),
    "INVALID_SAVE_ROOT",
    "Save root must be a JSON object."
  );
  const sourceVersion = getSaveVersion(original, project.versionPath);
  if (sourceVersion > project.currentVersion) {
    throw new CompatError(
      "FUTURE_SAVE_VERSION",
      `Save version ${sourceVersion} is newer than configured version ${project.currentVersion}.`,
      { sourceVersion, currentVersion: project.currentVersion }
    );
  }
  if (targetVersion > project.currentVersion) {
    throw new CompatError(
      "TARGET_VERSION_UNCONFIGURED",
      `Target version ${targetVersion} is newer than configured version ${project.currentVersion}.`,
      { targetVersion, currentVersion: project.currentVersion }
    );
  }

  validateSaveVersion(project, original, sourceVersion);
  const plan = planMigrations(project.migrations, sourceVersion, targetVersion);
  let current = deepClone(original);
  const trace = [];

  for (const descriptor of plan) {
    const before = current;
    try {
      current = await runMigrationFile(before, descriptor, project);
    } catch (error) {
      const wrapped = asCompatError(error, "MIGRATION_EXECUTION_FAILED");
      throw new CompatError(
        wrapped.code,
        `Migration ${descriptor.from}->${descriptor.to} failed: ${wrapped.message}`,
        {
          ...wrapped.details,
          from: descriptor.from,
          to: descriptor.to,
          file: descriptor.relativeFile
        }
      );
    }
    setSaveVersion(current, project.versionPath, descriptor.to);
    validateSaveVersion(project, current, descriptor.to);
    const change = diffJson(before, current);
    trace.push({
      from: descriptor.from,
      to: descriptor.to,
      file: descriptor.relativeFile,
      type: descriptor.type,
      digest: digest(current),
      changes: change.total
    });
  }

  return {
    sourceVersion,
    targetVersion,
    save: current,
    digest: digest(current),
    trace,
    diff: diffJson(original, current)
  };
}

function serializeError(error) {
  const wrapped = asCompatError(error);
  const diagnostics = Array.isArray(wrapped.details?.diagnostics)
    ? wrapped.details.diagnostics.slice(0, 20)
    : undefined;
  return {
    code: wrapped.code,
    message: wrapped.message,
    ...(diagnostics ? { diagnostics } : {})
  };
}

export async function verifyProject(project) {
  for (let version = 1; version <= project.currentVersion; version += 1) {
    planMigrations(project.migrations, version, project.currentVersion);
  }

  const fixtureResults = [];
  const coveredVersions = new Set();
  for (const fixture of project.fixtures) {
    const result = {
      file: toPosixPath(fixture.relative),
      ok: false,
      sourceVersion: null,
      targetVersion: project.currentVersion,
      steps: [],
      failures: []
    };

    try {
      const original = await readJson(fixture.absolute, "save fixture");
      result.sourceVersion = getSaveVersion(original, project.versionPath);
      coveredVersions.add(result.sourceVersion);

      const first = await migrateSave(project, original);
      const second = await migrateSave(project, original);
      if (first.digest !== second.digest || !deepEqual(first.save, second.save)) {
        throw new CompatError(
          "NON_DETERMINISTIC_MIGRATION",
          "Running the same fixture twice produced different migrated saves.",
          { firstDigest: first.digest, secondDigest: second.digest }
        );
      }

      const invariantFailures = checkInvariants(
        original,
        first.save,
        project.invariants,
        first.sourceVersion
      );
      result.steps = first.trace;
      result.digest = first.digest;
      result.diff = first.diff;
      result.failures.push(...invariantFailures);
      result.ok = invariantFailures.length === 0;
    } catch (error) {
      result.failures.push(serializeError(error));
    }

    fixtureResults.push(result);
  }

  const expectedVersions = Array.from(
    { length: project.currentVersion },
    (_, index) => index + 1
  );
  const missingVersions = expectedVersions.filter(
    (version) => !coveredVersions.has(version)
  );
  const coverageFailures = missingVersions.map((version) => ({
    code: "FIXTURE_VERSION_MISSING",
    message: `No committed save fixture covers version ${version}.`,
    version
  }));
  const failedFixtures = fixtureResults.filter((fixture) => !fixture.ok).length;
  const ok = failedFixtures === 0 && coverageFailures.length === 0;

  return {
    formatVersion: 1,
    tool: {
      name: "savegame-compat",
      version: VERSION
    },
    project: project.name,
    currentVersion: project.currentVersion,
    ok,
    summary: {
      fixtures: fixtureResults.length,
      passed: fixtureResults.length - failedFixtures,
      failed: failedFixtures,
      migrationSteps: fixtureResults.reduce(
        (total, fixture) => total + fixture.steps.length,
        0
      )
    },
    coverage: {
      expectedVersions,
      fixtureVersions: [...coveredVersions].sort((left, right) => left - right),
      missingVersions,
      failures: coverageFailures
    },
    fixtures: fixtureResults
  };
}
