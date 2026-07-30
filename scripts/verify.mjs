import { runNode } from "./lib.mjs";

const checks = [
  ["scripts/lint.mjs"],
  ["--test"],
  ["scripts/acceptance.mjs"],
  ["scripts/secret-scan.mjs"],
  ["scripts/link-check.mjs"],
  ["scripts/reproducibility.mjs"],
  ["scripts/package-smoke.mjs"]
];

for (const arguments_ of checks) {
  runNode(arguments_);
}

process.stdout.write("Full verification passed.\n");
