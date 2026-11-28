import { describe, expect, it } from "vitest";
import {
  buildLitresKey,
  buildYandexKey,
  formatRawText,
  groupByBook,
  htmlToPlainText,
  MAX_RAW_TEXT_CHARS,
  oldestFirst,
  type BookQuote,
} from "./book-quote.js";

const KEY_PATTERN = /^[a-z0-9:_-]{8,80}$/;

function quote(overrides: Partial<BookQuote> = {}): BookQuote {
  return {
    key: "bq:lr:1:aaaaaaaa",
    site: "LitRes",
    bookId: "1",
    bookTitle: "Deep Work",
    authors: ["Cal Newport"],
    text: "Focus is a skill.",
    note: "",
    quotedAt: new Date("2026-03-04T10:00:00Z"),
    ...overrides,
  };
}

describe("quote keys", () => {
  it("should give the same Yandex quote the same server-valid key on every run", () => {
    const input = { bookUuid: "ABCDEF12-0000-4000-8000-000000000001", position: "epubcfi(/6/4)", text: "x" };

    expect(buildYandexKey(input)).toBe(buildYandexKey({ ...input, text: "changed text" }));
    expect(buildYandexKey(input)).toMatch(KEY_PATTERN);
  });

  it("should fall back to the text when Yandex gives no position marker", () => {
    const base = { bookUuid: "abcdef12-0000-4000-8000-000000000001" };

    expect(buildYandexKey({ ...base, text: "one" })).not.toBe(buildYandexKey({ ...base, text: "two" }));
  });

  it("should prefer the Yandex quote id when the API returns one", () => {
    const key = buildYandexKey({ bookUuid: "b0000000-0000-4000-8000-000000000001", quoteId: "Q123abc", text: "x" });

    expect(key.endsWith(":q123abc")).toBe(true);
  });

  it("should lowercase LitRes keys so the server accepts them", () => {
    expect(buildLitresKey("20648007", "AB12CD34-0000-4000-8000-00000000000F")).toMatch(KEY_PATTERN);
  });
});

describe("htmlToPlainText", () => {
  it("should turn LitRes html into one clean line of text", () => {
    expect(htmlToPlainText("<p>Hello&nbsp;&amp; <b>bye</b></p><p>second</p>")).toBe("Hello & bye second");
  });
});

describe("formatRawText", () => {
  it("should lay out title, authors, site, date and quote", () => {
    expect(formatRawText(quote())).toBe('"Deep Work" by Cal Newport (LitRes, 2026-03-04)\n\nFocus is a skill.');
  });

  it("should add the owner's note only when one was written", () => {
    expect(formatRawText(quote({ note: "Try this" }))).toContain("\n\nMy note: Try this");
  });

  it("should never exceed the 20000 character cap the server accepts", () => {
    expect(formatRawText(quote({ text: "a".repeat(30000) })).length).toBeLessThanOrEqual(MAX_RAW_TEXT_CHARS);
  });
});

describe("groupByBook and oldestFirst", () => {
  it("should group quotes by site and book, labelling each group with the book", () => {
    const groups = groupByBook([quote(), quote({ key: "bq:lr:2:bbbbbbbb", bookId: "2", bookTitle: "Other" }), quote({ key: "bq:lr:1:cccccccc" })]);

    expect(groups.map((g) => [g.origin, g.quotes.length])).toEqual([
      ["LitRes: Deep Work", 2],
      ["LitRes: Other", 1],
    ]);
  });

  it("should order the oldest quote first so the backlog drains in order", () => {
    const old = quote({ key: "bq:lr:1:old00000", quotedAt: new Date("2020-01-01") });
    const undated = quote({ key: "bq:lr:1:nodate00", quotedAt: null });

    expect(oldestFirst([undated, quote(), old]).map((q) => q.key)).toEqual([old.key, "bq:lr:1:aaaaaaaa", undated.key]);
  });
});
