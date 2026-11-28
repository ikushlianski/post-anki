import { createHash } from "node:crypto";
import { z } from "zod";

export const MAX_RAW_TEXT_CHARS = 20000;
export const MAX_ORIGIN_CHARS = 120;
const KEY_PATTERN = /^[a-z0-9:_-]{8,80}$/;

export type BookSite = "Yandex Books" | "LitRes";

export const bookQuoteSchema = z.object({
  key: z.string().regex(KEY_PATTERN),
  site: z.enum(["Yandex Books", "LitRes"]),
  bookId: z.string().min(1),
  bookTitle: z.string().min(1),
  authors: z.array(z.string()),
  text: z.string().min(1),
  note: z.string(),
  quotedAt: z.date().nullable(),
});

export type BookQuote = z.infer<typeof bookQuoteSchema>;

export function sha256Prefix(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 16);
}

export function isValidKey(key: string): boolean {
  return KEY_PATTERN.test(key);
}

function composeKey(prefix: string, book: string, id: string): string {
  const key = `${prefix}:${book}:${id}`.toLowerCase();

  if (isValidKey(key)) {
    return key;
  }

  const cleanBook = book.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40);

  if (!cleanBook) {
    return "";
  }

  return `${prefix}:${cleanBook}:${createHash("sha256").update(`${book}\u0000${id}`).digest("hex").slice(0, 16)}`;
}

export function buildYandexKey(input: {
  bookUuid: string;
  quoteId?: string | null;
  position?: string | null;
  text: string;
}): string {
  const id = input.quoteId?.trim() || sha256Prefix(input.position || input.text);

  return composeKey("bq:ya", input.bookUuid, id);
}

export function buildLitresKey(artId: string, quoteUuid: string): string {
  return composeKey("bq:lr", artId, quoteUuid);
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function htmlToPlainText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&(\w+);/g, (match, name: string) => ENTITIES[name] ?? match)
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join(" ");
}

function formatDay(date: Date | null): string {
  return date ? date.toISOString().slice(0, 10) : "";
}

export function formatRawText(quote: BookQuote): string {
  const by = quote.authors.length > 0 ? ` by ${quote.authors.join(", ")}` : "";
  const when = formatDay(quote.quotedAt);
  const where = when ? `${quote.site}, ${when}` : quote.site;
  const head = `"${quote.bookTitle}"${by} (${where})`;
  const note = quote.note ? `\n\nMy note: ${quote.note}` : "";
  const full = `${head}\n\n${quote.text}${note}`;

  if (full.length <= MAX_RAW_TEXT_CHARS) {
    return full;
  }

  return `${full.slice(0, MAX_RAW_TEXT_CHARS - 1)}…`;
}

export function formatOrigin(quote: BookQuote): string {
  return `${quote.site}: ${quote.bookTitle}`.slice(0, MAX_ORIGIN_CHARS);
}

export interface BookGroup {
  origin: string;
  quotes: BookQuote[];
}

export function groupByBook(quotes: readonly BookQuote[]): BookGroup[] {
  const groups = new Map<string, BookGroup>();

  for (const quote of quotes) {
    const id = `${quote.site}:${quote.bookId}`;
    const group = groups.get(id) ?? { origin: formatOrigin(quote), quotes: [] };

    group.quotes.push(quote);
    groups.set(id, group);
  }

  return [...groups.values()];
}

export function oldestFirst(quotes: readonly BookQuote[]): BookQuote[] {
  const time = (quote: BookQuote) => quote.quotedAt?.getTime() ?? Number.POSITIVE_INFINITY;

  return [...quotes].sort((a, b) => time(a) - time(b) || a.key.localeCompare(b.key));
}

export function parseQuoteDate(value: unknown): Date | null {
  if (typeof value !== "string" && typeof value !== "number") {
    return null;
  }

  const date = new Date(typeof value === "number" && value < 1e11 ? value * 1000 : value);

  return Number.isNaN(date.getTime()) ? null : date;
}
