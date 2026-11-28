import { PRODUCTION_URL } from "./support-files.js";

export function resolveApiUrl(args: readonly string[]): string {
  const index = args.indexOf("--api-url");

  if (index < 0) {
    return PRODUCTION_URL;
  }

  const value = args[index + 1];

  if (!value || value.startsWith("--")) {
    throw new Error("--api-url needs an address");
  }

  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new Error("--api-url is not a valid address");
  }

  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";

  if (url.protocol === "https:" || (url.protocol === "http:" && local)) {
    return url.toString().replace(/\/$/, "");
  }

  throw new Error("--api-url must be https (http is allowed only for localhost or 127.0.0.1)");
}
