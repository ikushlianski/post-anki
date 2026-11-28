import { describe, expect, it } from "vitest";
import { SourceAuthError } from "./quote-source.js";
import { chmod, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createPythonDumpRunner, createYandexSource } from "./yandex-source.js";

const BOOK = "b0000000-0000-4000-8000-000000000001";
const dump = {
  library: [{ uuid: BOOK, title: "Atomic Habits", authors: ["James Clear", "Co Author"] }],
  quotes: [
    { id: null, bookUuid: BOOK, cfi: "epubcfi(/6/2)", content: "Habits compound.", comment: "yes", createdAt: "2026-01-05T08:00:00Z", state: "exists" },
    { id: null, bookUuid: BOOK, cfi: "x", content: "Gone", comment: null, createdAt: null, state: "removed" },
    { id: null, bookUuid: "unknown-book", cfi: "y", content: "Orphan", comment: null, createdAt: null, state: "exists" },
  ],
};

describe("Yandex source", () => {
  it("should join quotes to the library by book uuid and keep only live quotes", async () => {
    const source = createYandexSource({ token: "t", runDump: async () => JSON.stringify(dump) });
    const quotes = await source.fetchQuotes();

    expect(quotes.map((q) => q.bookTitle)).toEqual(["Atomic Habits", "Unknown book"]);
    expect(quotes[0]).toMatchObject({ authors: ["James Clear", "Co Author"], note: "yes", text: "Habits compound." });
  });

  it("should pass the token only to the dump runner", async () => {
    let received = "";
    const source = createYandexSource({ token: "secret-y0", runDump: async (token) => ((received = token), JSON.stringify(dump)) });

    await source.fetchQuotes();

    expect(received).toBe("secret-y0");
  });

  it("should surface an unauthorized token plainly", async () => {
    const source = createYandexSource({
      token: "t",
      runDump: async () => {
        throw new SourceAuthError("Yandex Books rejected the token.");
      },
    });

    await expect(source.fetchQuotes()).rejects.toThrow("rejected the token");
  });

  it("should fail clearly on a dump with an unexpected shape", async () => {
    const source = createYandexSource({ token: "t", runDump: async () => "{}" });

    await expect(source.fetchQuotes()).rejects.toThrow("unexpected shape");
  });
});

describe("Python dump runner", () => {
  it("should not put the token into the failure message when the script echoes it", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "bq-y-"));
    const script = path.join(dir, "fail.sh");

    await writeFile(script, 'echo \'{"error":"bad request y0_secret_value rejected"}\' >&2\nexit 1\n');
    await chmod(script, 0o700);

    const run = createPythonDumpRunner("/bin/sh", script);
    const error = await run("y0_secret_value").catch((e: Error) => e);

    expect((error as Error).message).toContain("dump failed");
    expect((error as Error).message).not.toContain("y0_secret_value");
  });
});
