import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { escapeHtml, stableStringify } from "./utils.js";

export function renderHumanReport(report, { color = false } = {}) {
  const mark = report.ok ? "PASS" : "FAIL";
  const heading = `${mark} ${report.project}: ${report.summary.passed}/${report.summary.fixtures} fixtures compatible with save version ${report.currentVersion}`;
  const lines = [heading];

  for (const fixture of report.fixtures) {
    const status = fixture.ok ? "ok" : "x";
    const route =
      fixture.sourceVersion === null
        ? "unknown"
        : `${fixture.sourceVersion}->${fixture.targetVersion}`;
    lines.push(
      `  [${status}] ${fixture.file}  ${route}  ${fixture.steps.length} step${
        fixture.steps.length === 1 ? "" : "s"
      }`
    );
    for (const failure of fixture.failures) {
      lines.push(`      ${failure.code}: ${failure.message}`);
    }
  }

  for (const failure of report.coverage.failures) {
    lines.push(`  [x] ${failure.code}: ${failure.message}`);
  }

  lines.push(
    `Migration executions: ${report.summary.migrationSteps}; fixture versions: ${
      report.coverage.fixtureVersions.join(", ") || "none"
    }`
  );
  return `${lines.join("\n")}\n`;
}

function fixtureRow(fixture) {
  const failures =
    fixture.failures.length === 0
      ? "—"
      : fixture.failures
          .map(
            (failure) =>
              `<code>${escapeHtml(failure.code)}</code> ${escapeHtml(failure.message)}`
          )
          .join("<br>");
  const digest = fixture.digest
    ? `<code title="${escapeHtml(fixture.digest)}">${escapeHtml(
        fixture.digest.slice(0, 12)
      )}</code>`
    : "—";
  return `<tr>
    <td><span class="status ${fixture.ok ? "pass" : "fail"}">${
      fixture.ok ? "PASS" : "FAIL"
    }</span></td>
    <td><code>${escapeHtml(fixture.file)}</code></td>
    <td>${fixture.sourceVersion ?? "?"} → ${fixture.targetVersion}</td>
    <td>${fixture.steps.length}</td>
    <td>${fixture.diff?.total ?? "—"}</td>
    <td>${digest}</td>
    <td>${failures}</td>
  </tr>`;
}

export function renderHtmlReport(report) {
  const title = `${report.project} save compatibility report`;
  const coverage = report.coverage.fixtureVersions
    .map((version) => `<span class="version">v${version}</span>`)
    .join(" ");
  const coverageFailures =
    report.coverage.failures.length === 0
      ? ""
      : `<section class="callout"><h2>Coverage gaps</h2>${report.coverage.failures
          .map((failure) => `<p>${escapeHtml(failure.message)}</p>`)
          .join("")}</section>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <title>${escapeHtml(title)}</title>
  <style>
    :root{font-family:Inter,ui-sans-serif,system-ui,sans-serif;color:#172033;background:#f4f6fb}
    *{box-sizing:border-box}body{margin:0;padding:40px 22px}main{max-width:1180px;margin:auto}
    header{background:#101a31;color:#f8fbff;border-radius:18px;padding:30px;box-shadow:0 18px 50px #17203320}
    .eyebrow{font:700 12px/1.4 ui-monospace,monospace;letter-spacing:.12em;text-transform:uppercase;color:#8ed8ff}
    h1{margin:.35rem 0 .6rem;font-size:clamp(2rem,5vw,3.5rem);line-height:1}p{line-height:1.6}
    .summary{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:18px 0}
    .metric{background:#fff;border:1px solid #dce2ee;border-radius:14px;padding:18px}
    .metric strong{display:block;font-size:2rem}.metric span{color:#657086}
    .version{display:inline-block;background:#dff5ff;color:#075b80;border-radius:99px;padding:5px 10px;margin:2px;font:700 12px ui-monospace,monospace}
    .result{font-weight:800;color:${report.ok ? "#55e6a5" : "#ff8e8e"}}
    .table-wrap{overflow:auto;background:#fff;border:1px solid #dce2ee;border-radius:14px}
    table{width:100%;border-collapse:collapse;font-size:14px}th,td{text-align:left;padding:14px;border-bottom:1px solid #e5e9f2;vertical-align:top}
    th{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#68738a;background:#f9fafc}
    code{font-family:ui-monospace,SFMono-Regular,Consolas,monospace}.status{font:800 11px ui-monospace,monospace;padding:5px 8px;border-radius:5px}
    .status.pass{background:#dff8ea;color:#08643a}.status.fail{background:#ffe3e3;color:#9b2222}
    .callout{background:#fff1d6;border:1px solid #f0c96c;border-radius:14px;padding:18px;margin:18px 0}
    footer{color:#6c7587;margin-top:20px;font-size:13px}
    @media(max-width:700px){body{padding:18px 10px}.summary{grid-template-columns:repeat(2,1fr)}header{padding:22px}}
    @media(prefers-color-scheme:dark){:root{color:#e9edf6;background:#0b1020}.metric,.table-wrap{background:#111a2d;border-color:#27334b}th{background:#162039;color:#aab5c9}th,td{border-color:#27334b}.metric span,footer{color:#aab5c9}.callout{background:#2d2515;border-color:#665323}}
  </style>
</head>
<body>
<main>
  <header>
    <div class="eyebrow">savegame-compat v${escapeHtml(report.tool.version)}</div>
    <h1>${escapeHtml(report.project)}</h1>
    <p class="result">${report.ok ? "All committed saves still load." : "Compatibility regression detected."}</p>
    <p>Target save format: v${report.currentVersion} · Covered: ${coverage || "none"}</p>
  </header>
  <section class="summary">
    <div class="metric"><strong>${report.summary.fixtures}</strong><span>fixtures</span></div>
    <div class="metric"><strong>${report.summary.passed}</strong><span>passed</span></div>
    <div class="metric"><strong>${report.summary.failed}</strong><span>failed</span></div>
    <div class="metric"><strong>${report.summary.migrationSteps}</strong><span>migration runs</span></div>
  </section>
  ${coverageFailures}
  <section class="table-wrap">
    <table>
      <thead><tr><th>Result</th><th>Fixture</th><th>Route</th><th>Steps</th><th>Changes</th><th>Digest</th><th>Failure</th></tr></thead>
      <tbody>${report.fixtures.map(fixtureRow).join("\n")}</tbody>
    </table>
  </section>
  <footer>Generated locally. Reports show paths, counts, and hashes—not save contents.</footer>
</main>
</body>
</html>
`;
}

export async function writeReportFiles(report, { json, html } = {}) {
  const written = [];
  if (json) {
    const absolute = path.resolve(json);
    await mkdir(path.dirname(absolute), { recursive: true });
    await writeFile(absolute, `${stableStringify(report, 2)}\n`, "utf8");
    written.push(absolute);
  }
  if (html) {
    const absolute = path.resolve(html);
    await mkdir(path.dirname(absolute), { recursive: true });
    await writeFile(absolute, renderHtmlReport(report), "utf8");
    written.push(absolute);
  }
  return written;
}
