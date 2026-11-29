import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { resolveApiUrl } from "./api-url.js";
import { createMcpSubmitter } from "./knowledge-submitter.js";
import { createLitresSource } from "./litres-client.js";
import { redactSecrets } from "./redact.js";
import { reportRun, type RunContext } from "./report-run.js";
import { parseTrigger } from "./run-record.js";
import { runImport } from "./run-import.js";
import {
  defaultSupportDir,
  loadConfig,
  loadFiledKeys,
  readSecret,
  recordRunFailure,
  saveFiledKeys,
  saveRunState,
} from "./support-files.js";
import { createPythonDumpRunner, createYandexSource } from "./yandex-source.js";
import type { QuoteSource } from "./quote-source.js";

const execFileAsync = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));

async function ensureVenv(supportDir: string): Promise<string> {
  const venv = path.join(supportDir, "venv");
  const python = path.join(venv, "bin", "python");

  if (!existsSync(python)) {
    await execFileAsync("python3", ["-m", "venv", venv]);
    await execFileAsync(python, ["-m", "pip", "install", "--quiet", "yandex-book-api==2.0.0"]);
  }

  return python;
}

async function run(args: string[], secrets: string[], supportDir: string, ctx: RunContext): Promise<number> {
  const dryRun = args.includes("--dry-run");
  const apiUrl = resolveApiUrl(args);

  ctx.apiUrl = apiUrl;

  const { config, warnings: configWarnings } = await loadConfig(supportDir);
  const sources: QuoteSource[] = [];
  const setupErrors: string[] = [];

  try {
    const python = await ensureVenv(supportDir);
    const token = await readSecret(supportDir, "yandex-token-command");

    secrets.push(token);
    sources.push(createYandexSource({ token, runDump: createPythonDumpRunner(python, path.join(here, "yandex_dump.py")) }));
  } catch (error) {
    const message = error instanceof Error ? error.message : "failed";

    setupErrors.push(`Yandex Books setup: ${message}`);
    ctx.setupFailures.push({ site: "Yandex Books", message });
  }

  try {
    const login = await readSecret(supportDir, "litres-login-command");
    const password = await readSecret(supportDir, "litres-password-command");

    secrets.push(login, password);
    sources.push(createLitresSource({ login, password, bookIds: config.litresBookIds }));
  } catch (error) {
    const message = error instanceof Error ? error.message : "failed";

    setupErrors.push(`LitRes setup: ${message}`);
    ctx.setupFailures.push({ site: "LitRes", message });
  }

  const postAnkiToken = dryRun ? "dry-run" : await readSecret(supportDir, "postanki-token-command");

  secrets.push(postAnkiToken);
  ctx.postAnkiToken = dryRun ? null : postAnkiToken;

  const submitter = createMcpSubmitter(apiUrl, postAnkiToken);
  const loadedKeys = await loadFiledKeys(supportDir);
  const setupWarnings = [...configWarnings, ...(loadedKeys.warning ? [loadedKeys.warning] : [])];

  try {
    const { state, failed, skipped, failedQuotes } = await runImport({
      sources,
      submitter,
      filedKeys: loadedKeys.keys,
      saveFiledKeys: (keys) => saveFiledKeys(supportDir, keys),
      dailyLimit: config.dailyLimit,
      dryRun,
      now: () => new Date(),
      log: (line) => console.log(redactSecrets(line, secrets)),
      warnings: setupWarnings,
    });
    const lastError =
      redactSecrets([...setupErrors, ...(state.lastError ? [state.lastError] : [])].join("; "), secrets) || null;
    const sites = Object.fromEntries(
      Object.entries(state.sites).map(([site, outcome]) => [
        site,
        { ...outcome, error: outcome.error === null ? null : redactSecrets(outcome.error, secrets) },
      ]),
    );
    const warnings = state.warnings.map((warning) => redactSecrets(warning, secrets));

    const cleanState = { ...state, sites, warnings, lastError };

    ctx.result = { state: cleanState, skipped, failedQuotes };

    if (!dryRun) {
      await saveRunState(supportDir, cleanState);
    }

    console.log(`filed=${state.filed} alreadyPresent=${state.alreadyPresent} remaining=${state.remainingUnfiled}`);

    for (const warning of warnings) {
      console.warn(warning);
    }

    if (lastError) {
      console.error(lastError);
    }

    return failed || setupErrors.length > 0 ? 1 : 0;
  } finally {
    await submitter.close();
  }
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const supportDir = defaultSupportDir();
  const secrets: string[] = [];
  const dryRun = args.includes("--dry-run");
  const trigger = parseTrigger(args);
  const startedAt = new Date();
  const runId = randomUUID();
  const ctx: RunContext = { postAnkiToken: null, apiUrl: null, result: null, setupFailures: [] };
  let code: number;
  let crashMessage: string | null = null;

  try {
    code = await run(args, secrets, supportDir, ctx);
  } catch (error) {
    crashMessage = redactSecrets(error instanceof Error ? error.message : "Import failed", secrets);
    code = 1;
    console.error(crashMessage);

    if (!dryRun) {
      await recordRunFailure(supportDir, crashMessage, new Date()).catch(() => undefined);
    }
  }

  await reportRun({ dryRun, runId, trigger, startedAt, ctx, crashMessage, secrets, supportDir });

  return code;
}

main().then((code) => process.exit(code));
