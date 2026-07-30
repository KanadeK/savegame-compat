import { readFile } from "node:fs/promises";
import path from "node:path";
import { ROOT, walkFiles } from "./lib.mjs";

const patterns = [
  {
    name: "GitHub token",
    expression: new RegExp(["gh", "p_[A-Za-z0-9]{30,}"].join(""), "gu")
  },
  {
    name: "OpenAI-style key",
    expression: new RegExp(["sk", "-[A-Za-z0-9_-]{24,}"].join(""), "gu")
  },
  {
    name: "AWS access key",
    expression: new RegExp(["AK", "IA[0-9A-Z]{16}"].join(""), "gu")
  },
  {
    name: "Private key",
    expression: new RegExp(["-----BEGIN ", "(?:RSA |EC |OPENSSH )?PRIVATE KEY-----"].join(""), "gu")
  }
];
const textual = new Set([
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
  include: (filePath) => textual.has(path.extname(filePath).toLowerCase())
});
const findings = [];

for (const filePath of files) {
  if (filePath === new URL(import.meta.url).pathname) {
    continue;
  }
  const source = await readFile(filePath, "utf8");
  for (const pattern of patterns) {
    pattern.expression.lastIndex = 0;
    if (pattern.expression.test(source)) {
      findings.push(`${path.relative(ROOT, filePath)}: ${pattern.name}`);
    }
  }
}

if (findings.length > 0) {
  process.stderr.write(`Potential secrets found:\n${findings.join("\n")}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`Secret scan passed for ${files.length} text files.\n`);
}
