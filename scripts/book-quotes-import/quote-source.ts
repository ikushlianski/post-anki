import type { BookQuote, BookSite } from "./book-quote.js";

export interface QuoteSource {
  readonly site: BookSite;
  readonly fetchQuotes: () => Promise<readonly BookQuote[]>;
}

export class SourceAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SourceAuthError";
  }
}
