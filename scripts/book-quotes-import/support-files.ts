import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { z } from "zod";

const execFileAsync = promisify(execFile);

export const PRODUCTION_URL = "https://postanki.ilya.online";

export function defaultSupportDir(): string {
  return path.join(os.homedir(), "Library", "Application Support", "PostAnki", "book-quotes");
}

export const configSchema = z.object({
  apiUrl: z.string().url().default(PRODUCTION_URL),
  litresBookIds: z.array(z.string().regex(/^\d+$/)).default([]),
  dailyLimit: z.number().int().min(1).max(100).default(10),
});

export type ImporterConfig = z.infer<typeof configSchema>;

export async function loadConfig(supportDir: string): Promise<ImporterConfig> {
  let raw = "{}";

  try {
    raw = await fs.readFile(path.join(supportDir, "config.json"), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }

  return configSchema.parse(JSON.parse(raw));
}

export async function readSecret(supportDir: string, name: string): Promise<string> {
  const file = path.join(supportDir, name);
  let mode: number;

  try {
    mode = (await fs.stat(file)).mode & 0o777;
  } catch {
    throw new Error(`Secret command file missing: ${name}`);
  }

  if (mode !== 0o600) {
    throw new Error(`Secret command file ${name} must have mode 600`);
  }

  const command = (await fs.readFile(file, "utf8")).split("\n")[0]?.trim() ?? "";

  if (!command) {
    throw new Error(`Secret command file ${name} is empty`);
  }

  try {
    const { stdout } = await execFileAsync("/bin/sh", ["-c", command], { timeout: 30_000 });
    const secret = stdout.trim();

    if (!secret) {
      throw new Error("empty output");
    }

    return secret;
  } catch {
    throw new Error(`Secret command in ${name} failed or printed nothing`);
  }
}

const filedKeysSchema = z.object({ keys: z.array(z.string()) });

export async function loadFiledKeys(supportDir: string): Promise<Set<string>> {
  try {
    const raw = await fs.readFile(path.join(supportDir, "filed-keys.json"), "utf8");

    return new Set(filedKeysSchema.parse(JSON.parse(raw)).keys);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return new Set();
    }

    throw error;
  }
}

export async function saveFiledKeys(supportDir: string, keys: ReadonlySet<string>): Promise<void> {
  await fs.mkdir(supportDir, { recursive: true });
  await fs.writeFile(path.join(supportDir, "filed-keys.json"), JSON.stringify({ keys: [...keys].sort() }), "utf8");
}

export const siteOutcomeSchema = z.object({
  ok: z.boolean(),
  fetched: z.number().int(),
  error: z.string().nullable(),
});

export const runStateSchema = z.object({
  lastRunAt: z.string(),
  sites: z.record(siteOutcomeSchema),
  filed: z.number().int(),
  alreadyPresent: z.number().int(),
  remainingUnfiled: z.number().int(),
  lastError: z.string().nullable(),
});

export type RunState = z.infer<typeof runStateSchema>;

export async function saveRunState(supportDir: string, state: RunState): Promise<void> {
  await fs.mkdir(supportDir, { recursive: true });
  await fs.writeFile(path.join(supportDir, "state.json"), JSON.stringify(state, null, 2), "utf8");
}
