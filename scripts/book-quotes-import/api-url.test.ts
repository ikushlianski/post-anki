import { describe, expect, it } from "vitest";
import { resolveApiUrl } from "./api-url.js";
import { PRODUCTION_URL } from "./support-files.js";

describe("resolveApiUrl", () => {
  it("should use production unless the flag is given", () => {
    expect(resolveApiUrl(["--dry-run"])).toBe(PRODUCTION_URL);
  });

  it("should accept https and http only for local addresses", () => {
    expect(resolveApiUrl(["--api-url", "https://staging.example.com"])).toBe("https://staging.example.com");
    expect(resolveApiUrl(["--api-url", "http://localhost:3001"])).toBe("http://localhost:3001");
    expect(resolveApiUrl(["--api-url", "http://127.0.0.1:3001"])).toBe("http://127.0.0.1:3001");
  });

  it("should refuse plain http to a remote host so the token is never sent in clear text", () => {
    expect(() => resolveApiUrl(["--api-url", "http://evil.example.com"])).toThrow("https");
  });

  it("should fail when the flag has no value or a bad one", () => {
    expect(() => resolveApiUrl(["--api-url"])).toThrow("needs an address");
    expect(() => resolveApiUrl(["--api-url", "--dry-run"])).toThrow("needs an address");
    expect(() => resolveApiUrl(["--api-url", "nonsense"])).toThrow("not a valid");
  });
});
