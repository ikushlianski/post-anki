import { randomUUID } from "node:crypto";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { assertLocalDbTarget } from "../db/assert-local-db-target.js";
import { closeDb } from "../db/client.js";

const base = process.env.DATABASE_URL ?? "";
assertLocalDbTarget(base);
const name = `subject_suggestions_${randomUUID().replace(/-/g, "_")}`;
const url = new URL(base);
url.pathname = `/${name}`;
const admin = new pg.Pool({ connectionString: base });
await admin.query(`CREATE DATABASE ${name}`);
const pool = new pg.Pool({ connectionString: url.toString() });
await migrate(drizzle(pool), { migrationsFolder: new URL("../db/migrations", import.meta.url).pathname, migrationsTable: "drizzle_migrations_api" });
process.env.DATABASE_URL = url.toString();
process.env.OPENROUTER_API_KEY ??= "unused-in-integration-test";
const { listKnowledgeSubjectSuggestions } = await import("./subject-knowledge-suggestions.repo.js");

beforeEach(async () => {
  await pool.query("TRUNCATE knowledge_sources, subjects CASCADE");
  await pool.query("INSERT INTO subjects (id, name) VALUES ('a', 'A'), ('b', 'B'), ('c', 'C'), ('d', 'D')");
});

afterAll(async () => {
  await pool.end();
  await closeDb();
  await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin.end();
});

describe("knowledge subject suggestions", () => {
  it("should rank manual notes from the past week by frequency before older subjects", async () => {
    await pool.query(`INSERT INTO knowledge_sources (id, kind, subject_id, created_at, source_url, import_key) VALUES
      ('1', 'prose', 'a', now() - interval '2 days', NULL, NULL),
      ('2', 'prose', 'a', now() - interval '1 day', NULL, NULL),
      ('3', 'prose', 'b', now(), NULL, 'split:abc:0'),
      ('4', 'prose', 'b', now(), NULL, 'split:abc:1'),
      ('5', 'prose', 'c', now() - interval '8 days', NULL, NULL),
      ('6', 'book-quote', 'd', now(), NULL, NULL),
      ('7', 'prose', 'd', now(), 'https://example.com', NULL)`);
    expect(await listKnowledgeSubjectSuggestions()).toEqual(['a', 'b', 'c']);
  });

  it("should use the three most recent subjects when there are no notes this week", async () => {
    await pool.query(`INSERT INTO knowledge_sources (id, kind, subject_id, created_at) VALUES
      ('1', 'prose', 'a', now() - interval '8 days'),
      ('2', 'prose', 'b', now() - interval '9 days'),
      ('3', 'prose', 'c', now() - interval '10 days'),
      ('4', 'prose', 'd', now() - interval '11 days')`);
    expect(await listKnowledgeSubjectSuggestions()).toEqual(['a', 'b', 'c']);
  });
});
