import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ROOT, runGit, runNode } from "./lib.mjs";

runNode(["scripts/verify.mjs"]);

const status = runGit(["status", "--porcelain"], { capture: true }).stdout.trim();
assert.equal(status, "", `worktree is not clean:\n${status}`);

const diffCheck = runGit(["diff", "--check", "HEAD"], { capture: true });
assert.equal(diffCheck.status, 0);

const packageJson = JSON.parse(await readFile(path.join(ROOT, "package.json"), "utf8"));
const changelog = await readFile(path.join(ROOT, "CHANGELOG.md"), "utf8");
assert.match(changelog, new RegExp(`\\[${packageJson.version.replaceAll(".", "\\.")}\\]`, "u"));

const authors = runGit(
  ["log", "--format=%an <%ae>|%cn <%ce>|%B"],
  { capture: true }
).stdout;
assert.doesNotMatch(authors, /Co-authored-by:/iu);
for (const line of authors.split("\n").filter((entry) => entry.includes("|"))) {
  const [author, committer] = line.split("|");
  assert.equal(author, "KanadeK <121669563+KanadeK@users.noreply.github.com>");
  assert.equal(committer, "KanadeK <121669563+KanadeK@users.noreply.github.com>");
}

const tracked = runGit(["ls-files"], { capture: true }).stdout.split(/\r?\n/u);
for (const forbidden of [/^artifacts\//u, /(^|\/)\.env($|\.)/u, /node_modules/u]) {
  assert.equal(
    tracked.some((file) => forbidden.test(file)),
    false,
    `tracked forbidden file matching ${forbidden}`
  );
}

process.stdout.write(
  `Release check passed for v${packageJson.version}: clean tree, verified artifacts, and KanadeK-only history.\n`
);
