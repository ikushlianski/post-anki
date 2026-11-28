import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { createMcpSubmitter } from "./knowledge-submitter.js";
import { createLitresSource } from "./litres-client.js";
import { runImport } from "./run-import.js";
import {
  defaultSupportDir,
  loadConfig,
  loadFiledKeys,
  readSecret,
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

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const urlFlag = args.indexOf("--api-url");
  const supportDir = defaultSupportDir();
  const config = await loadConfig(supportDir);
  const apiUrl = urlFlag >= 0 ? (args[urlFlag + 1] ?? config.apiUrl) : config.apiUrl;
  const sources: QuoteSource[] = [];
  const setupErrors: string[] = [];

  try {
    const python = await ensureVenv(supportDir);
    const token = await readSecret(supportDir, "yandex-token-command");

    sources.push(createYandexSource({ token, runDump: createPythonDumpRunner(python, path.join(here, "yandex_dump.py")) }));
  } catch (error) {
    setupErrors.push(`Yandex Books setup: ${error instanceof Error ? error.message : "failed"}`);
  }

  try {
    const login = await readSecret(supportDir, "litres-login-command");
    const password = await readSecret(supportDir, "litres-password-command");

    sources.push(createLitresSource({ login, password, bookIds: config.litresBookIds }));
  } catch (error) {
    setupErrors.push(`LitRes setup: ${error instanceof Error ? error.message : "failed"}`);
  }

  const postAnkiToken = dryRun ? "dry-run" : await readSecret(supportDir, "postanki-token-command");
  const submitter = createMcpSubmitter(apiUrl, postAnkiToken);
  const filedKeys = await loadFiledKeys(supportDir);

  try {
    const { state, failed } = await runImport({
      sources,
      submitter,
      filedKeys,
      saveFiledKeys: (keys) => saveFiledKeys(supportDir, keys),
      dailyLimit: config.dailyLimit,
      dryRun,
      now: () => new Date(),
      log: (line) => console.log(line),
    });
    const lastError = [...setupErrors, ...(state.lastError ? [state.lastError] : [])].join("; ") || null;

    if (!dryRun) {
      await saveRunState(supportDir, { ...state, lastError });
    }

    console.log(`filed=${state.filed} alreadyPresent=${state.alreadyPresent} remaining=${state.remainingUnfiled}`);

    if (lastError) {
      console.error(lastError);
    }

    return failed || setupErrors.length > 0 ? 1 : 0;
  } finally {
    await submitter.close();
  }
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : "Import failed");
    process.exit(1);
  },
);
