import { describe, expect, it } from "vitest";
import { redactSecrets } from "./redact.js";

describe("redactSecrets", () => {
  it("should hide every occurrence of each secret in recorded text", () => {
    expect(redactSecrets("failed with y0_token and y0_token; pw=hunter22", ["y0_token", "hunter22"])).toBe(
      "failed with [redacted] and [redacted]; pw=[redacted]",
    );
  });

  it("should hide the longer secret first when one contains another", () => {
    expect(redactSecrets("abcd-efgh", ["abcd", "abcd-efgh"])).toBe("[redacted]");
  });

  it("should leave text alone when there are no usable secrets", () => {
    expect(redactSecrets("plain", ["", "ab"])).toBe("plain");
  });
});
