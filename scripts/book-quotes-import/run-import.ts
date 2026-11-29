import { bookQuoteSchema, formatOrigin, formatRawText, isValidKey, groupByBook, oldestFirst, type BookQuote } from "./book-quote.js";
import type { KnowledgeSubmitter } from "./knowledge-submitter.js";
import type { QuoteSource } from "./quote-source.js";
import type { RunState } from "./support-files.js";

const MAX_NOTES_PER_CALL = 100;

export interface ImportDeps {
  sources: readonly QuoteSource[];
  submitter: KnowledgeSubmitter;
  filedKeys: Set<string>;
  saveFiledKeys: (keys: ReadonlySet<string>) => Promise<void>;
  dailyLimit: number;
  dryRun: boolean;
  now: () => Date;
  log: (line: string) => void;
  warnings?: readonly string[];
}

export interface ImportResult {
  state: RunState;
  failed: boolean;
  skipped: number;
  failedQuotes: number;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : "unknown error";
}

export async function runImport(deps: ImportDeps): Promise<ImportResult> {
  const sites: RunState["sites"] = {};
  const errors: string[] = [];
  const fetched: BookQuote[] = [];

  for (const source of deps.sources) {
    try {
      const quotes = await source.fetchQuotes();

      fetched.push(...quotes);
      sites[source.site] = { ok: true, fetched: quotes.length, error: null };
    } catch (error) {
      sites[source.site] = { ok: false, fetched: 0, error: describe(error) };
      errors.push(`${source.site}: ${describe(error)}`);
    }
  }

  const unfiled = new Map<string, BookQuote>();
  const warnings: string[] = [...(deps.warnings ?? [])];
  let skipped = 0;
  let failedQuotes = 0;

  for (const quote of fetched) {
    if (!bookQuoteSchema.safeParse(quote).success) {
      warnings.push(`Skipped a ${quote.site} quote from "${formatOrigin(quote)}": ${isValidKey(quote.key) ? "invalid-quote-fields" : "invalid-quote-key"}`);

      skipped += 1;

      continue;
    }

    if (!deps.filedKeys.has(quote.key) && !unfiled.has(quote.key)) {
      unfiled.set(quote.key, quote);
    }
  }

  const todayBatch = oldestFirst([...unfiled.values()]).slice(0, deps.dailyLimit);
  let filed = 0;
  let alreadyPresent = 0;
  let confirmed = 0;

  for (const group of groupByBook(todayBatch)) {
    for (let start = 0; start < group.quotes.length; start += MAX_NOTES_PER_CALL) {
      const chunk = group.quotes.slice(start, start + MAX_NOTES_PER_CALL);

      if (deps.dryRun) {
        for (const quote of chunk) {
          deps.log(`would file ${quote.key} "${quote.bookTitle}": ${quote.text.slice(0, 60)}`);
        }

        continue;
      }

      try {
        const counts = await deps.submitter.submit({
          origin: group.origin,
          notes: chunk.map((quote) => ({ key: quote.key, text: formatRawText(quote) })),
        });

        if (counts.created + counts.alreadyPresent < chunk.length) {
          throw new Error("Post Anki did not confirm every note");
        }

        filed += counts.created;
        alreadyPresent += counts.alreadyPresent;
        confirmed += chunk.length;

        for (const quote of chunk) {
          deps.filedKeys.add(quote.key);
        }

        await deps.saveFiledKeys(deps.filedKeys);
      } catch (error) {
        failedQuotes += chunk.length;
        errors.push(`${group.origin}: ${describe(error)}`);
      }
    }
  }

  const remainingUnfiled = deps.dryRun ? unfiled.size - todayBatch.length : unfiled.size - confirmed;
  const state: RunState = {
    lastRunAt: deps.now().toISOString(),
    sites,
    filed,
    alreadyPresent,
    remainingUnfiled,
    warnings,
    lastError: errors.length > 0 ? errors.join("; ") : null,
  };

  return { state, failed: errors.length > 0, skipped, failedQuotes };
}
