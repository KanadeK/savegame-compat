import { spawnSync } from "node:child_process";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export async function walkFiles(
  directory,
  {
    ignoredDirectories = new Set([".git", "artifacts", "coverage", "node_modules"]),
    include
  } = {}
) {
  const files = [];
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    if (entry.isDirectory() && ignoredDirectories.has(entry.name)) {
      continue;
    }
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walkFiles(absolute, { ignoredDirectories, include })));
    } else if (entry.isFile() && (!include || include(absolute))) {
      files.push(absolute);
    }
  }
  return files;
}

export function runNode(arguments_, options = {}) {
  const result = spawnSync(process.execPath, arguments_, {
    cwd: ROOT,
    encoding: "utf8",
    stdio: options.capture ? "pipe" : "inherit",
    env: { ...process.env, ...options.env },
    ...options
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0 && !options.allowFailure) {
    const detail = options.capture
      ? `\n${result.stdout ?? ""}${result.stderr ?? ""}`
      : "";
    throw new Error(
      `Command failed (${result.status}): node ${arguments_.join(" ")}${detail}`
    );
  }
  return result;
}

export function runGit(arguments_, options = {}) {
  const result = spawnSync("git", arguments_, {
    cwd: ROOT,
    encoding: "utf8",
    stdio: options.capture === false ? "inherit" : "pipe"
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0 && !options.allowFailure) {
    throw new Error(
      `Git command failed (${result.status}): git ${arguments_.join(" ")}\n${
        result.stderr ?? ""
      }`
    );
  }
  return result;
}

export function runNpm(arguments_, options = {}) {
  const npmCli = process.env.npm_execpath;
  if (!npmCli) {
    throw new Error(
      "npm_execpath is unavailable. Run this script through an npm script, for example `npm run package`."
    );
  }
  return runNode([npmCli, ...arguments_], {
    ...options,
    env: {
      npm_config_cache: path.join(ROOT, ".npm-cache"),
      ...(options.env ?? {})
    }
  });
}

export async function sha256File(filePath) {
  const { createHash } = await import("node:crypto");
  const source = await readFile(filePath);
  return createHash("sha256").update(source).digest("hex");
}

export async function fileSize(filePath) {
  return (await stat(filePath)).size;
}
