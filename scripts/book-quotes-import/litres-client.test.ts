import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { createLitresSource } from "./litres-client.js";
import { SourceAuthError } from "./quote-source.js";

interface Seen {
  method: string;
  url: string;
  sid: string | undefined;
}

let server: http.Server | undefined;

afterEach(() => {
  server?.close();
  server = undefined;
});

async function start(handler: (seen: Seen, body: string) => { status: number; json: unknown }) {
  const seen: Seen[] = [];

  server = http.createServer((req, res) => {
    let body = "";

    req.on("data", (chunk: Buffer) => (body += chunk.toString()));
    req.on("end", () => {
      const entry = { method: req.method ?? "", url: req.url ?? "", sid: req.headers["session-id"] as string | undefined };

      seen.push(entry);

      const reply = handler(entry, body);

      res.writeHead(reply.status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(reply.json));
    });
  });
  await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));

  return { seen, baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

const okQuotes = {
  payload: {
    data: [
      { id: "AAAA1111-0000-4000-8000-000000000001", created_at: "2026-02-01T00:00:00Z", title: "Deep Work", quote_text: "<p>Focus &amp; calm</p>", note_text: "" },
      { id: "AAAA1111-0000-4000-8000-000000000002", created_at: "2026-02-02T00:00:00Z", title: "Deep Work", quote_text: "", note_text: "" },
    ],
  },
};

function route(seen: { method: string; url: string }) {
  return seen.url.startsWith("/auth/login")
    ? { status: 200, json: { payload: { data: { sid: "sid-1" } } } }
    : { status: 200, json: okQuotes };
}

describe("LitRes source", () => {
  it("should log in, read each configured book's quotes and skip empty ones", async () => {
    const { seen, baseUrl } = await start(route);
    const source = createLitresSource({ login: "u", password: "p", bookIds: ["42"], baseUrl, sleep: async () => {} });
    const quotes = await source.fetchQuotes();

    expect(quotes).toHaveLength(1);
    expect(quotes[0]).toMatchObject({ key: "bq:lr:42:aaaa1111-0000-4000-8000-000000000001", text: "Focus & calm", bookTitle: "Deep Work" });
    expect(seen.map((s) => `${s.method} ${s.url}`)).toEqual(["POST /auth/login", "GET /users/me/arts/42/fb3/quotes?is_epub=false"]);
    expect(seen[1]?.sid).toBe("sid-1");
  });

  it("should wait at least one second between requests", async () => {
    const { baseUrl } = await start(route);
    const waits: number[] = [];
    const source = createLitresSource({
      login: "u",
      password: "p",
      bookIds: ["1", "2"],
      baseUrl,
      sleep: async (ms) => void waits.push(ms),
      now: () => 0,
    });

    await source.fetchQuotes();

    expect(waits).toEqual([1000, 1000]);
  });

  it("should report a rejected login as an auth problem", async () => {
    const { baseUrl } = await start(() => ({ status: 401, json: { error: "bad" } }));
    const source = createLitresSource({ login: "u", password: "p", bookIds: ["1"], baseUrl, sleep: async () => {} });

    await expect(source.fetchQuotes()).rejects.toBeInstanceOf(SourceAuthError);
  });

  it("should not even log in when no books are configured", async () => {
    const { seen, baseUrl } = await start(route);
    const source = createLitresSource({ login: "u", password: "p", bookIds: [], baseUrl, sleep: async () => {} });

    expect(await source.fetchQuotes()).toEqual([]);
    expect(seen).toEqual([]);
  });
});
