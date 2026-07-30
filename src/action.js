import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { loadProject } from "./config.js";
import { verifyProject } from "./migration.js";
import { renderHumanReport, writeReportFiles } from "./reporter.js";

function getInput(environment, name, fallback) {
  const key = `INPUT_${name.toUpperCase()}`;
  const value = environment[key];
  return value === undefined || value.trim() === "" ? fallback : value.trim();
}

async function appendMultiline(filePath, key, value) {
  if (!filePath) {
    return;
  }
  const marker = `SAVEGAME_COMPAT_${Date.now()}_${process.pid}`;
  await appendFile(filePath, `${key}<<${marker}\n${value}\n${marker}\n`, "utf8");
}

export async function runAction(environment = process.env) {
  const config = getInput(environment, "CONFIG", "savegame.config.json");
  const jsonReport = getInput(
    environment,
    "JSON_REPORT",
    "artifacts/savegame-compat-report.json"
  );
  const htmlReport = getInput(
    environment,
    "HTML_REPORT",
    "artifacts/savegame-compat-report.html"
  );

  await mkdir(path.dirname(path.resolve(jsonReport)), { recursive: true });
  const project = await loadProject(config);
  const report = await verifyProject(project);
  await writeReportFiles(report, { json: jsonReport, html: htmlReport });
  const human = renderHumanReport(report);

  if (environment.GITHUB_STEP_SUMMARY) {
    const summary = `## ${report.ok ? "✅" : "❌"} Save compatibility\n\n\`\`\`text\n${human.trimEnd()}\n\`\`\`\n`;
    await appendFile(environment.GITHUB_STEP_SUMMARY, summary, "utf8");
  }
  await appendMultiline(environment.GITHUB_OUTPUT, "report", human.trimEnd());
  if (environment.GITHUB_OUTPUT) {
    await appendFile(
      environment.GITHUB_OUTPUT,
      `ok=${String(report.ok)}\njson_report=${jsonReport}\nhtml_report=${htmlReport}\n`,
      "utf8"
    );
  }
  return report;
}
