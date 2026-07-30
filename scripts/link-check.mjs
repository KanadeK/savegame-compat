import { stat } from "node:fs/promises";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { ROOT, walkFiles } from "./lib.mjs";

const markdownFiles = await walkFiles(ROOT, {
  include: (filePath) => path.extname(filePath).toLowerCase() === ".md"
});
const failures = [];
const linkPattern = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/gu;

for (const markdown of markdownFiles) {
  const source = await readFile(markdown, "utf8");
  for (const match of source.matchAll(linkPattern)) {
    const target = match[1];
    if (
      target.startsWith("#") ||
      /^(?:https?:|mailto:)/iu.test(target) ||
      target.includes("${{")
    ) {
      continue;
    }
    const withoutFragment = target.split("#", 1)[0].split("?", 1)[0];
    let decoded;
    try {
      decoded = decodeURIComponent(withoutFragment);
    } catch {
      failures.push(
        `${path.relative(ROOT, markdown)}: invalid URL encoding in ${target}`
      );
      continue;
    }
    const resolved = path.resolve(path.dirname(markdown), decoded);
    try {
      await stat(resolved);
    } catch {
      failures.push(
        `${path.relative(ROOT, markdown)}: missing local target ${target}`
      );
    }
  }
}

if (failures.length > 0) {
  process.stderr.write(`${failures.join("\n")}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`Local link check passed for ${markdownFiles.length} Markdown files.\n`);
}
