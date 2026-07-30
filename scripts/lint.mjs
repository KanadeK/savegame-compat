import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ROOT, walkFiles } from "./lib.mjs";
import { VERSION } from "../src/version.js";

const textExtensions = new Set([
  ".cjs",
  ".css",
  ".html",
  ".js",
  ".json",
  ".md",
  ".mjs",
  ".svg",
  ".yaml",
  ".yml"
]);
const files = await walkFiles(ROOT, {
  include: (filePath) => textExtensions.has(path.extname(filePath).toLowerCase())
});
const problems = [];

for (const filePath of files) {
  const relative = path.relative(ROOT, filePath);
  const source = await readFile(filePath, "utf8");
  if (!source.endsWith("\n")) {
    problems.push(`${relative}: missing final newline`);
  }
  if (source.includes("\r")) {
    problems.push(`${relative}: contains CR characters`);
  }
  source.split("\n").forEach((line, index) => {
    if (/[ \t]+$/u.test(line)) {
      problems.push(`${relative}:${index + 1}: trailing whitespace`);
    }
  });

  const extension = path.extname(filePath).toLowerCase();
  if (extension === ".json") {
    try {
      JSON.parse(source);
    } catch (error) {
      problems.push(`${relative}: invalid JSON (${error.message})`);
    }
  }
  if ([".js", ".mjs", ".cjs"].includes(extension)) {
    const checked = spawnSync(process.execPath, ["--check", filePath], {
      cwd: ROOT,
      encoding: "utf8"
    });
    if (checked.status !== 0) {
      problems.push(`${relative}: syntax error\n${checked.stderr}`);
    }
  }
}

const packageJson = JSON.parse(await readFile(path.join(ROOT, "package.json"), "utf8"));
if (packageJson.version !== VERSION) {
  problems.push(
    `package.json version ${packageJson.version} does not match src/version.js ${VERSION}`
  );
}
const action = await readFile(path.join(ROOT, "action.yml"), "utf8");
for (const required of ["using: node24", "main: action/index.js", "name: Savegame Compat"]) {
  if (!action.includes(required)) {
    problems.push(`action.yml is missing: ${required}`);
  }
}

if (problems.length > 0) {
  process.stderr.write(`${problems.join("\n")}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`Lint passed for ${files.length} text files.\n`);
}
