import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import { buildYandexKey, parseQuoteDate, type BookQuote } from "./book-quote.js";
import { redactSecrets } from "./redact.js";
import { SourceAuthError, type QuoteSource } from "./quote-source.js";

const execFileAsync = promisify(execFile);
const DUMP_TIMEOUT_MS = 300_000;

const dumpSchema = z.object({
  library: z.array(
    z.object({ uuid: z.string(), title: z.string().nullish(), authors: z.array(z.string()).nullish() }),
  ),
  quotes: z.array(
    z.object({
      id: z.string().nullish(),
      bookUuid: z.string().nullish(),
      cfi: z.string().nullish(),
      content: z.string().nullish(),
      comment: z.string().nullish(),
      createdAt: z.union([z.string(), z.number()]).nullish(),
      state: z.string().nullish(),
    }),
  ),
});
const failureSchema = z.object({ error: z.string(), errorType: z.string().optional() });

export type DumpRunner = (token: string) => Promise<string>;

export function createPythonDumpRunner(pythonBin: string, scriptPath: string): DumpRunner {
  return async (token) => {
    try {
      const { stdout } = await execFileAsync(pythonBin, [scriptPath], {
        env: { ...process.env, YANDEX_BOOKS_TOKEN: token },
        timeout: DUMP_TIMEOUT_MS,
        maxBuffer: 64 * 1024 * 1024,
      });

      return stdout;
    } catch (error) {
      const stderr = typeof (error as { stderr?: unknown }).stderr === "string" ? (error as { stderr: string }).stderr : "";
      const failure = failureSchema.safeParse(safeJson(stderr.trim().split("\n").pop() ?? ""));

      if (failure.success && failure.data.errorType === "UnauthorizedError") {
        throw new SourceAuthError("Yandex Books rejected the token. Get a fresh y0_ token and update the token command file.");
      }

      throw new Error(failure.success ? `Yandex Books dump failed: ${redactSecrets(failure.data.error, [token])}` : "Yandex Books dump failed");
    }
  };
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function createYandexSource(options: { token: string; runDump: DumpRunner }): QuoteSource {
  return {
    site: "Yandex Books",
    fetchQuotes: async () => {
      const parsed = dumpSchema.safeParse(safeJson(await options.runDump(options.token)));

      if (!parsed.success) {
        throw new Error("Yandex Books dump had an unexpected shape");
      }

      const books = new Map(parsed.data.library.map((book) => [book.uuid, book]));

      return parsed.data.quotes.flatMap((quote): BookQuote[] => {
        const text = quote.content?.trim() ?? "";

        if (!quote.bookUuid || !text || (quote.state && quote.state !== "exists")) {
          return [];
        }

        const book = books.get(quote.bookUuid);

        return [
          {
            key: buildYandexKey({ bookUuid: quote.bookUuid, quoteId: quote.id, position: quote.cfi, text }),
            site: "Yandex Books",
            bookId: quote.bookUuid,
            bookTitle: book?.title?.trim() || "Unknown book",
            authors: book?.authors ?? [],
            text,
            note: quote.comment?.trim() ?? "",
            quotedAt: parseQuoteDate(quote.createdAt),
          },
        ];
      });
    },
  };
}
