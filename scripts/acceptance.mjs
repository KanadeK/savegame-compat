import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ROOT, runNode } from "./lib.mjs";

const cli = path.join(ROOT, "bin", "savegame-compat.js");
const example = path.join(ROOT, "examples", "skyfarer");
const config = path.join(example, "savegame.config.json");
const fixture = path.join(example, "fixtures", "v1-veteran.json");
const temporary = await mkdtemp(path.join(os.tmpdir(), "savegame-compat-acceptance-"));

try {
  const verify = runNode(
    [cli, "verify", "--config", config],
    { capture: true }
  );
  assert.match(verify.stdout, /3\/3 fixtures compatible/);

  const inspect = runNode(
    [cli, "inspect", fixture, "--config", config, "--json"],
    { capture: true }
  );
  const inspection = JSON.parse(inspect.stdout);
  assert.equal(inspection.sourceVersion, 1);
  assert.equal(inspection.migrations.length, 2);

  const migrate = runNode(
    [cli, "migrate", fixture, "--config", config, "--stdout"],
    { capture: true }
  );
  const migrated = JSON.parse(migrate.stdout);
  assert.equal(migrated.meta.saveFormat, 3);
  assert.equal(migrated.profile.playerId, "pilot-veteran-001");

  const jsonReport = path.join(temporary, "report.json");
  const htmlReport = path.join(temporary, "report.html");
  runNode(
    [
      cli,
      "verify",
      "--config",
      config,
      "--json",
      jsonReport,
      "--html",
      htmlReport,
      "--quiet"
    ],
    { capture: true }
  );
  assert.equal(JSON.parse(await readFile(jsonReport, "utf8")).ok, true);
  const html = await readFile(htmlReport, "utf8");
  assert.doesNotMatch(html, /Mira|pilot-veteran-001|1250/);

  const broken = path.join(temporary, "broken-project");
  await cp(example, broken, { recursive: true });
  const brokenFixturePath = path.join(broken, "fixtures", "v1-veteran.json");
  const brokenFixture = JSON.parse(await readFile(brokenFixturePath, "utf8"));
  brokenFixture.wallet.gold = -1;
  await writeFile(
    brokenFixturePath,
    `${JSON.stringify(brokenFixture, null, 2)}\n`,
    "utf8"
  );
  const failed = runNode(
    [cli, "verify", "--config", path.join(broken, "savegame.config.json")],
    { capture: true, allowFailure: true }
  );
  assert.equal(failed.status, 1);
  assert.match(failed.stdout, /SCHEMA_VALIDATION_FAILED/);

  process.stdout.write(
    "Acceptance passed: verify, inspect, migrate, private reports, and a real failing fixture.\n"
  );
} finally {
  await rm(temporary, { recursive: true, force: true });
}
