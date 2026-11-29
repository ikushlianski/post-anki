import { describe, expect, it, vi } from "vitest";
import type { BookQuote } from "./book-quote.js";
import type { KnowledgeSubmitter, NoteBatch } from "./knowledge-submitter.js";
import type { QuoteSource } from "./quote-source.js";
import { runImport, type ImportDeps } from "./run-import.js";

function quote(n: number, site: BookQuote["site"] = "LitRes", bookId = "1"): BookQuote {
  return {
    key: `bq:${site === "LitRes" ? "lr" : "ya"}:${bookId}:q${String(n).padStart(6, "0")}`,
    site,
    bookId,
    bookTitle: `Book ${bookId}`,
    authors: [],
    text: `text ${n}`,
    note: "",
    quotedAt: new Date(2026, 0, n),
  };
}

function source(site: QuoteSource["site"], result: BookQuote[] | Error): QuoteSource {
  return { site, fetchQuotes: async () => (result instanceof Error ? Promise.reject(result) : result) };
}

function fakeSubmitter(present = 0): KnowledgeSubmitter & { batches: NoteBatch[] } {
  const batches: NoteBatch[] = [];

  return {
    batches,
    submit: async (batch) => {
      batches.push(batch);

      return { created: batch.notes.length - present, alreadyPresent: present };
    },
    close: async () => {},
  };
}

function deps(overrides: Partial<ImportDeps>): ImportDeps {
  return {
    sources: [],
    submitter: fakeSubmitter(),
    filedKeys: new Set(),
    saveFiledKeys: async () => {},
    dailyLimit: 10,
    dryRun: false,
    now: () => new Date("2026-11-29T07:30:00Z"),
    log: () => {},
    ...overrides,
  };
}

describe("runImport", () => {
  it("should file at most the daily limit, oldest first, and report the backlog left", async () => {
    const submitter = fakeSubmitter();
    const quotes = [5, 3, 4, 1, 2].map((n) => quote(n));
    const { state } = await runImport(deps({ sources: [source("LitRes", quotes)], submitter, dailyLimit: 3 }));

    expect(submitter.batches[0]?.notes.map((n) => n.key.slice(-6))).toEqual(["000001", "000002", "000003"]);
    expect(state).toMatchObject({ filed: 3, remainingUnfiled: 2 });
  });

  it("should not send quotes the local state already records as filed", async () => {
    const submitter = fakeSubmitter();
    const filedKeys = new Set([quote(1).key]);

    await runImport(deps({ sources: [source("LitRes", [quote(1), quote(2)])], submitter, filedKeys }));

    expect(submitter.batches[0]?.notes).toHaveLength(1);
  });

  it("should send one call per book with the site and title as origin", async () => {
    const submitter = fakeSubmitter();

    await runImport(deps({ sources: [source("LitRes", [quote(1, "LitRes", "1"), quote(2, "LitRes", "2")])], submitter }));

    expect(submitter.batches.map((b) => b.origin)).toEqual(["LitRes: Book 1", "LitRes: Book 2"]);
  });

  it("should remember keys only after the server confirmed them", async () => {
    const saved: string[][] = [];
    const failing: KnowledgeSubmitter = { submit: async () => Promise.reject(new Error("503")), close: async () => {} };
    const filedKeys = new Set<string>();
    const result = await runImport(
      deps({ sources: [source("LitRes", [quote(1)])], submitter: failing, filedKeys, saveFiledKeys: async (k) => void saved.push([...k]) }),
    );

    expect(filedKeys.size).toBe(0);
    expect(saved).toEqual([]);
    expect(result).toMatchObject({ failed: true, state: { remainingUnfiled: 1 } });
  });

  it("should count already-present quotes as filed locally so they are not retried", async () => {
    const filedKeys = new Set<string>();
    const { state } = await runImport(deps({ sources: [source("LitRes", [quote(1)])], submitter: fakeSubmitter(1), filedKeys }));

    expect(state).toMatchObject({ filed: 0, alreadyPresent: 1 });
    expect(filedKeys.size).toBe(1);
  });

  it("should still file from LitRes when Yandex fails, and report the failure", async () => {
    const submitter = fakeSubmitter();
    const result = await runImport(
      deps({ sources: [source("Yandex Books", new Error("Yandex token rejected")), source("LitRes", [quote(1)])], submitter }),
    );

    expect(submitter.batches).toHaveLength(1);
    expect(result.failed).toBe(true);
    expect(result.state.sites["Yandex Books"]).toMatchObject({ ok: false, error: "Yandex token rejected" });
    expect(result.state.sites["LitRes"]).toMatchObject({ ok: true, fetched: 1 });
  });

  it("should send nothing and save nothing in a dry run", async () => {
    const submitter = fakeSubmitter();
    const lines: string[] = [];
    const saveFiledKeys = vi.fn(async () => {});

    await runImport(deps({ sources: [source("LitRes", [quote(1)])], submitter, dryRun: true, saveFiledKeys, log: (l) => lines.push(l) }));

    expect(submitter.batches).toEqual([]);
    expect(saveFiledKeys).not.toHaveBeenCalled();
    expect(lines[0]).toContain("would file bq:lr:1:q000001");
  });

  it("should print only the key, the book title and the first 60 characters of a quote in a dry run", async () => {
    const lines: string[] = [];
    const long = { ...quote(1), text: `${"a".repeat(60)}SECRETTAIL`, note: "private note" };

    await runImport(deps({ sources: [source("LitRes", [long])], dryRun: true, log: (l) => lines.push(l) }));

    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("Book 1");
    expect(lines[0]).toContain("a".repeat(60));
    expect(lines[0]).not.toMatch(/SECRETTAIL|private note/);
  });

  it("should skip a quote with an unusable key with a named warning and still file the others", async () => {
    const submitter = fakeSubmitter();
    const bad = { ...quote(1), key: "bq:lr:1:BAD KEY" };
    const { state, failed } = await runImport(deps({ sources: [source("LitRes", [bad, quote(2)])], submitter }));

    expect(submitter.batches[0]?.notes.map((n) => n.key)).toEqual([quote(2).key]);
    expect(state.warnings).toEqual([expect.stringContaining("invalid-quote-key")]);
    expect(state.warnings[0]).not.toContain("text 1");
    expect(failed).toBe(false);
  });

  it("should carry setup warnings into the run result", async () => {
    const { state } = await runImport(deps({ warnings: ["config warning"] }));

    expect(state.warnings).toEqual(["config warning"]);
  });

  it("should count skipped quotes and quotes whose batch could not be filed", async () => {
    const bad = { ...quote(1), key: "bq:lr:1:BAD KEY" };
    const submitter: KnowledgeSubmitter = { submit: async () => Promise.reject(new Error("refused")), close: async () => {} };
    const result = await runImport(deps({ sources: [source("LitRes", [bad, quote(2), quote(3)])], submitter }));

    expect(result).toMatchObject({ skipped: 1, failedQuotes: 2, failed: true });
  });
});
