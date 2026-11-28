import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, expectTypeOf, it } from "vitest";
import type { QuoteSource } from "./quote-source.js";

const here = import.meta.dirname;
const sourceFiles = readdirSync(here).filter((f) => /\.(ts|py)$/.test(f) && !f.endsWith(".test.ts"));
const FORBIDDEN = [
  /\bDELETE\b/,
  /\.delete\s*\(/,
  /\bdelete[A-Z_]\w*/,
  /\bremove[A-Z_]\w*/,
  /\bdelete_\w+/,
  /\bremove_\w+/,
  /method:\s*["'](PUT|PATCH)["']/,
];

describe("source clients are read-only", () => {
  it("should not mention any delete, remove, PUT or PATCH call in the importer source", () => {
    const hits = sourceFiles.flatMap((file) => {
      const text = readFileSync(path.join(here, file), "utf8");

      return FORBIDDEN.filter((pattern) => pattern.test(text)).map((pattern) => `${file}: ${pattern}`);
    });

    expect(hits).toEqual([]);
  });

  it("should expose only a fetch operation on a quote source", () => {
    expectTypeOf<keyof QuoteSource>().toEqualTypeOf<"site" | "fetchQuotes">();
    expect(sourceFiles.length).toBeGreaterThan(5);
  });
});
