import { describe, expect, it } from "vitest";
import { extractionSourceKind } from "./knowledge-source-kind.repo.js";

describe("extraction source provenance", () => {
  it("should distinguish pasted notes from author text and imported URLs", () => {
    expect(extractionSourceKind({ kind: "prose", sourceUrl: null, origin: null })).toBe("prose");
    expect(extractionSourceKind({ kind: "prose", sourceUrl: null, origin: "imported-text" })).toBe("imported-prose");
    expect(extractionSourceKind({ kind: "prose", sourceUrl: "https://example.com", origin: null })).toBe("imported-prose");
    expect(extractionSourceKind({ kind: "book-quote", sourceUrl: null, origin: null })).toBe("book-quote");
  });
});
