import { z } from "zod";
import { buildLitresKey, htmlToPlainText, parseQuoteDate, type BookQuote } from "./book-quote.js";
import { SourceAuthError, type QuoteSource } from "./quote-source.js";

export const LITRES_API_BASE = "https://api.litres.ru/foundation/api";
const APP_ID = "115";
const REQUEST_TIMEOUT_MS = 30_000;
const MIN_REQUEST_GAP_MS = 1000;

const envelopeSchema = z.object({
  error: z.unknown().optional(),
  payload: z.object({ data: z.unknown() }).nullish(),
});
const sidSchema = z.object({ sid: z.string().min(1) });
const quoteSchema = z.object({
  id: z.string(),
  created_at: z.string().nullish(),
  title: z.string().nullish(),
  quote_text: z.string().nullish(),
  note_text: z.string().nullish(),
});

export interface LitresOptions {
  login: string;
  password: string;
  bookIds: readonly string[];
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

class LitresApiError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "LitresApiError";
  }
}

export function createLitresSource(options: LitresOptions): QuoteSource {
  const baseUrl = options.baseUrl ?? LITRES_API_BASE;
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const now = options.now ?? Date.now;
  let lastRequestAt = Number.NEGATIVE_INFINITY;

  async function call(path: string, init: { method: "GET" | "POST"; sid?: string; body?: unknown }) {
    const wait = lastRequestAt + MIN_REQUEST_GAP_MS - now();

    if (wait > 0) {
      await sleep(wait);
    }

    lastRequestAt = now();

    const headers: Record<string, string> = {
      Accept: "application/json",
      "App-Id": APP_ID,
      "Client-Host": "www.litres.ru",
    };

    if (init.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }

    if (init.sid) {
      headers["Session-Id"] = init.sid;
    }

    const response = await fetchImpl(`${baseUrl}${path}`, {
      method: init.method,
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const raw: unknown = await response.json().catch(() => undefined);
    const envelope = envelopeSchema.safeParse(raw);
    const hasError = envelope.success && envelope.data.error != null;

    if (!response.ok || hasError) {
      throw new LitresApiError(`LitRes answered HTTP ${response.status}`, response.status);
    }

    if (!envelope.success) {
      throw new LitresApiError("LitRes returned an unexpected response shape", response.status);
    }

    return envelope.data.payload?.data;
  }

  async function login(): Promise<string> {
    try {
      const data = await call("/auth/login", { method: "POST", body: { login: options.login, password: options.password } });
      const parsed = sidSchema.safeParse(data);

      if (!parsed.success) {
        throw new SourceAuthError("LitRes login response had no session id");
      }

      return parsed.data.sid;
    } catch (error) {
      if (error instanceof LitresApiError && (error.status === 401 || error.status === 403)) {
        throw new SourceAuthError("LitRes rejected the login. Check the login and password commands.");
      }

      throw error;
    }
  }

  async function fetchBook(sid: string, artId: string): Promise<BookQuote[]> {
    const data = await call(`/users/me/arts/${encodeURIComponent(artId)}/fb3/quotes?is_epub=false`, { method: "GET", sid });
    const parsed = z.array(quoteSchema).safeParse(data ?? []);

    if (!parsed.success) {
      throw new LitresApiError(`LitRes quotes for book ${artId} did not match the expected shape`);
    }

    return parsed.data.flatMap((quote) => {
      const text = htmlToPlainText(quote.quote_text ?? "");
      const note = htmlToPlainText(quote.note_text ?? "");

      if (!text && !note) {
        return [];
      }

      return [
        {
          key: buildLitresKey(artId, quote.id),
          site: "LitRes" as const,
          bookId: artId,
          bookTitle: quote.title?.trim() || `Book ${artId}`,
          authors: [],
          text: text || note,
          note: text ? note : "",
          quotedAt: parseQuoteDate(quote.created_at),
        },
      ];
    });
  }

  return {
    site: "LitRes",
    fetchQuotes: async () => {
      if (options.bookIds.length === 0) {
        return [];
      }

      const sid = await login();
      const quotes: BookQuote[] = [];

      for (const artId of options.bookIds) {
        quotes.push(...(await fetchBook(sid, artId)));
      }

      return quotes;
    },
  };
}
