import path from "node:path";
import { loadProject } from "./config.js";
import { CompatError, asCompatError } from "./errors.js";
import { checkInvariants } from "./invariants.js";
import { initProject } from "./init.js";
import {
  getSaveVersion,
  migrateSave,
  planMigrations,
  validateSaveVersion,
  verifyProject
} from "./migration.js";
import { renderHumanReport, writeReportFiles } from "./reporter.js";
import { readJson, stableStringify, writeJsonAtomic } from "./utils.js";
import { VERSION } from "./version.js";

const HELP = `savegame-compat ${VERSION}

Test every committed game save through its real migration chain.

Usage:
  savegame-compat init [directory] [--force]
  savegame-compat verify [--config file] [--json report.json] [--html report.html]
  savegame-compat inspect <save.json> [--config file] [--json]
  savegame-compat migrate <save.json> [--config file] [--to version] [--out file]
  savegame-compat --version

Options:
  -c, --config <file>   Project config (default: savegame.config.json)
      --json [file]     Machine output for inspect, or JSON report path for verify
      --html <file>     Self-contained HTML report path
  -o, --out <file>      Migrated save output path
      --to <version>    Target save version (default: currentVersion)
      --stdout          Write the migrated save to stdout
      --force           Allow overwriting the selected output/starter files
      --quiet           Suppress the human verify report
  -h, --help            Show help
  -V, --version         Show version
`;

const VALUE_OPTIONS = new Set(["config", "html", "out", "to"]);
const OPTIONAL_VALUE_OPTIONS = new Set(["json"]);
const BOOLEAN_OPTIONS = new Set(["stdout", "force", "quiet", "help", "version"]);
const ALIASES = new Map([
  ["c", "config"],
  ["o", "out"],
  ["h", "help"],
  ["V", "version"]
]);

function parseArguments(arguments_) {
  const options = {};
  const positionals = [];
  for (let index = 0; index < arguments_.length; index += 1) {
    const token = arguments_[index];
    if (token === "--") {
      positionals.push(...arguments_.slice(index + 1));
      break;
    }
    if (!token.startsWith("-") || token === "-") {
      positionals.push(token);
      continue;
    }

    const long = token.startsWith("--");
    const raw = long ? token.slice(2) : token.slice(1);
    const [providedName, inlineValue] = raw.split(/=(.*)/su, 2);
    const name = long ? providedName : ALIASES.get(providedName);
    if (!name) {
      throw new CompatError("UNKNOWN_OPTION", `Unknown option: ${token}`);
    }
    if (BOOLEAN_OPTIONS.has(name)) {
      if (inlineValue !== undefined) {
        throw new CompatError("OPTION_VALUE_UNEXPECTED", `${token} does not take a value.`);
      }
      options[name] = true;
      continue;
    }
    if (VALUE_OPTIONS.has(name)) {
      const value = inlineValue ?? arguments_[index + 1];
      if (value === undefined || value.startsWith("-")) {
        throw new CompatError("OPTION_VALUE_MISSING", `${token} requires a value.`);
      }
      if (inlineValue === undefined) {
        index += 1;
      }
      options[name] = value;
      continue;
    }
    if (OPTIONAL_VALUE_OPTIONS.has(name)) {
      const next = inlineValue ?? arguments_[index + 1];
      if (inlineValue !== undefined) {
        options[name] = inlineValue;
      } else if (next !== undefined && !next.startsWith("-")) {
        options[name] = next;
        index += 1;
      } else {
        options[name] = true;
      }
      continue;
    }
    throw new CompatError("UNKNOWN_OPTION", `Unknown option: ${token}`);
  }
  return { options, positionals };
}

function defaultMigratedPath(input) {
  const extension = path.extname(input);
  const base = extension ? input.slice(0, -extension.length) : input;
  return `${base}.migrated.json`;
}

function errorExitCode(error) {
  return [
    "UNKNOWN_OPTION",
    "OPTION_VALUE_UNEXPECTED",
    "OPTION_VALUE_MISSING",
    "USAGE_ERROR"
  ].includes(error.code)
    ? 2
    : 1;
}

export async function runCli(
  arguments_,
  {
    cwd = process.cwd(),
    stdout = (value) => process.stdout.write(value),
    stderr = (value) => process.stderr.write(value)
  } = {}
) {
  try {
    const { options, positionals } = parseArguments(arguments_);
    if (options.version || positionals[0] === "version") {
      stdout(`${VERSION}\n`);
      return 0;
    }
    if (options.help || positionals.length === 0) {
      stdout(HELP);
      return 0;
    }

    const command = positionals[0];
    const config = options.config ?? "savegame.config.json";
    if (command === "init") {
      if (positionals.length > 2) {
        throw new CompatError("USAGE_ERROR", "init accepts at most one directory.");
      }
      const directory = path.resolve(cwd, positionals[1] ?? ".");
      const files = await initProject(directory, { force: options.force === true });
      stdout(`Created save compatibility project with ${files.length} files in ${directory}\n`);
      return 0;
    }

    if (command === "verify") {
      if (positionals.length !== 1) {
        throw new CompatError("USAGE_ERROR", "verify does not accept positional arguments.");
      }
      if (options.json === true) {
        throw new CompatError(
          "USAGE_ERROR",
          "verify --json requires a report file path."
        );
      }
      const project = await loadProject(config, cwd);
      const report = await verifyProject(project);
      await writeReportFiles(report, {
        json: options.json ? path.resolve(cwd, options.json) : undefined,
        html: options.html ? path.resolve(cwd, options.html) : undefined
      });
      if (!options.quiet) {
        stdout(renderHumanReport(report));
      }
      return report.ok ? 0 : 1;
    }

    if (command === "inspect") {
      if (positionals.length !== 2) {
        throw new CompatError("USAGE_ERROR", "inspect requires exactly one save file.");
      }
      const project = await loadProject(config, cwd);
      const input = path.resolve(cwd, positionals[1]);
      const save = await readJson(input, "save file");
      const sourceVersion = getSaveVersion(save, project.versionPath);
      validateSaveVersion(project, save, sourceVersion);
      const plan = planMigrations(
        project.migrations,
        sourceVersion,
        project.currentVersion
      );
      const inspection = {
        file: input,
        valid: true,
        sourceVersion,
        targetVersion: project.currentVersion,
        migrations: plan.map(({ from, to, relativeFile, type }) => ({
          from,
          to,
          file: relativeFile,
          type
        }))
      };
      if (options.json === true) {
        stdout(`${stableStringify(inspection, 2)}\n`);
      } else {
        stdout(
          `Valid save v${sourceVersion}; ${plan.length} migration step${
            plan.length === 1 ? "" : "s"
          } to v${project.currentVersion}.\n`
        );
        for (const step of inspection.migrations) {
          stdout(`  ${step.from}->${step.to} ${step.file} (${step.type})\n`);
        }
      }
      return 0;
    }

    if (command === "migrate") {
      if (positionals.length !== 2) {
        throw new CompatError("USAGE_ERROR", "migrate requires exactly one save file.");
      }
      if (options.stdout && options.out) {
        throw new CompatError(
          "USAGE_ERROR",
          "Choose either --stdout or --out, not both."
        );
      }
      const project = await loadProject(config, cwd);
      const input = path.resolve(cwd, positionals[1]);
      const save = await readJson(input, "save file");
      const targetVersion =
        options.to === undefined ? project.currentVersion : Number(options.to);
      if (!Number.isInteger(targetVersion) || targetVersion <= 0) {
        throw new CompatError("USAGE_ERROR", "--to must be a positive integer.");
      }
      const migrated = await migrateSave(project, save, { targetVersion });
      const failures = checkInvariants(
        save,
        migrated.save,
        project.invariants,
        migrated.sourceVersion
      );
      if (failures.length > 0) {
        throw new CompatError(
          "INVARIANT_FAILED",
          `Migrated save failed ${failures.length} game invariant${
            failures.length === 1 ? "" : "s"
          }.`,
          { failures }
        );
      }

      if (options.stdout) {
        stdout(`${stableStringify(migrated.save, 2)}\n`);
      } else {
        const output = path.resolve(
          cwd,
          options.out ?? defaultMigratedPath(positionals[1])
        );
        await writeJsonAtomic(output, migrated.save, { force: options.force === true });
        stdout(
          `Migrated save v${migrated.sourceVersion}->v${targetVersion} in ${
            migrated.trace.length
          } step${migrated.trace.length === 1 ? "" : "s"}: ${output}\n`
        );
      }
      return 0;
    }

    throw new CompatError("USAGE_ERROR", `Unknown command: ${command}`);
  } catch (error) {
    const wrapped = asCompatError(error);
    stderr(`[${wrapped.code}] ${wrapped.message}\n`);
    return errorExitCode(wrapped);
  }
}

export { HELP };
