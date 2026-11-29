import { describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";

process.env.DATABASE_URL ??= "postgres://user:pass@localhost:5432/db";

const { listImportRuns } = await import("./import-run.repo.js");

describe("listImportRuns", () => {
  it("should order by start time descending and pass the limit to the query", async () => {
    const limit = vi.fn().mockResolvedValue([]);
    const orderBy = vi.fn().mockReturnValue({ limit });
    const db = { select: () => ({ from: () => ({ orderBy }) }) };

    await listImportRuns(7, db as never);

    const order = orderBy.mock.calls[0]![0] as SQL;

    expect(new PgDialect().sqlToQuery(order).sql).toBe('"import_runs"."started_at" desc');
    expect(limit).toHaveBeenCalledWith(7);
  });
});
