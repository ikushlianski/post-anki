import { chmod, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig, loadFiledKeys, PRODUCTION_URL, readSecret, saveFiledKeys } from "./support-files.js";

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
  it("should default to production, ten a day and no books when there is no config file", async () => {
    expect(await loadConfig(await dir())).toEqual({ apiUrl: PRODUCTION_URL, litresBookIds: [], dailyLimit: 10 });
  });

  it("should read the daily limit and LitRes book ids from config.json", async () => {
    const d = await dir();

    await writeFile(path.join(d, "config.json"), JSON.stringify({ litresBookIds: ["20648007"], dailyLimit: 5 }));

    expect(await loadConfig(d)).toMatchObject({ litresBookIds: ["20648007"], dailyLimit: 5 });
  });

  it("should round-trip the locally filed keys", async () => {
    const d = await dir();

    await saveFiledKeys(d, new Set(["bq:lr:1:aaaaaaaa"]));

    expect([...(await loadFiledKeys(d))]).toEqual(["bq:lr:1:aaaaaaaa"]);
    expect((await loadFiledKeys(await dir())).size).toBe(0);
  });
});
