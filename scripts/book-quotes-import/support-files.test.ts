import { chmod, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig, loadFiledKeys, readSecret, recordRunFailure, saveFiledKeys } from "./support-files.js";

async function dir() {
  return mkdtemp(path.join(os.tmpdir(), "bq-"));
}

describe("readSecret", () => {
  it("should run the one-line command in a mode 600 file and return its output", async () => {
    const d = await dir();
    const file = path.join(d, "token-command");

    await writeFile(file, "printf 'abc123'\n");
    await chmod(file, 0o600);

    expect(await readSecret(d, "token-command")).toBe("abc123");
  });

  it("should refuse a command file other users can read", async () => {
    const d = await dir();
    const file = path.join(d, "token-command");

    await writeFile(file, "printf 'abc'\n");
    await chmod(file, 0o644);

    await expect(readSecret(d, "token-command")).rejects.toThrow("mode 600");
  });

  it("should not leak the secret or the command in the error when the command fails", async () => {
    const d = await dir();
    const file = path.join(d, "token-command");

    await writeFile(file, "echo hunter2 >&2; exit 3\n");
    await chmod(file, 0o600);

    await expect(readSecret(d, "token-command")).rejects.not.toThrow(/hunter2|exit 3/);
  });
});

describe("config and filed keys", () => {
  it("should default to ten a day and no books when there is no config file", async () => {
    expect(await loadConfig(await dir())).toEqual({ config: { litresBookIds: [], dailyLimit: 10 }, warnings: [] });
  });

  it("should read the daily limit and LitRes book ids from config.json", async () => {
    const d = await dir();

    await writeFile(path.join(d, "config.json"), JSON.stringify({ litresBookIds: ["20648007"], dailyLimit: 5 }));

    expect((await loadConfig(d)).config).toMatchObject({ litresBookIds: ["20648007"], dailyLimit: 5 });
  });

  it("should ignore an apiUrl in config.json and warn so production cannot be redirected silently", async () => {
    const d = await dir();

    await writeFile(path.join(d, "config.json"), JSON.stringify({ apiUrl: "https://evil.example.com" }));

    const loaded = await loadConfig(d);

    expect(loaded.config).not.toHaveProperty("apiUrl");
    expect(loaded.warnings[0]).toContain("apiUrl is ignored");
  });

  it("should round-trip the locally filed keys without leaving temp files", async () => {
    const d = await dir();

    await saveFiledKeys(d, new Set(["bq:lr:1:aaaaaaaa"]));

    expect([...(await loadFiledKeys(d)).keys]).toEqual(["bq:lr:1:aaaaaaaa"]);
    expect(await readdir(d)).toEqual(["filed-keys.json"]);
    expect((await loadFiledKeys(await dir())).keys.size).toBe(0);
  });

  it("should treat a corrupt filed-keys file as empty and say so", async () => {
    const d = await dir();

    await writeFile(path.join(d, "filed-keys.json"), "{not json");

    const loaded = await loadFiledKeys(d);

    expect(loaded.keys.size).toBe(0);
    expect(loaded.warning).toContain("unreadable");
  });
});

describe("recordRunFailure", () => {
  it("should write the error and run time to state.json while keeping earlier counts", async () => {
    const d = await dir();
    const at = new Date("2026-11-29T07:30:00Z");

    await recordRunFailure(d, "config.json is broken", at);

    const state = JSON.parse(await readFile(path.join(d, "state.json"), "utf8"));

    expect(state).toMatchObject({ lastRunAt: at.toISOString(), lastError: "config.json is broken", filed: 0 });
  });
});
