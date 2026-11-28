---
state: confirmed
---

# Book quotes direct import

## What changes for the owner

Quotes highlighted in Yandex Books and LitRes reach Post Anki on their own, once a day, without the Me agent. A small job on the owner's Mac fetches the quotes and files each one into the production Post Anki as raw knowledge under a subject named Books. Post Anki then turns it into cards like any other source. Running the job again adds nothing, because every quote has a stable key.

A failed run shows a macOS notification the same day and is recorded in a status file the owner can read.

## Replaces

This replaces the Me agent route in the-me-agent `.planning/quotes-to-post-anki`. The Me agent is not in the path: no Inbox, no classifier, no approval. That plan folder lives in the other repo and is left as it is; it is superseded by this one.

## Rules

- Production only: the job talks to https://postanki.ilya.online with a token that has the knowledge-write scope. A different address is accepted only when passed on purpose.
- Nothing is ever deleted or changed at Yandex Books or LitRes. This is the most important rule while the job is in test mode: the source clients are read-only, and a test fails if they gain a delete call. Whether and how to remove quotes later is a separate decision after the owner trusts the import.
- About 10 new quotes are filed per day (a daily cap, default 10, oldest first). A local list of already-filed keys keeps the daily fetch and send work from growing as the library grows, without removing anything at the source.
- Quotes are filed without a subject, and Post Anki's own classification sorts each into a subject. There is no fixed Books subject.
- Secrets stay out of the repo and out of logs. Each secret is read by running a one-line command stored in a private file (mode 600) under `~/Library/Application Support/PostAnki/book-quotes/`, the same convention as the send-selection Quick Action.
- Dry run: a flag prints what would be filed and sends nothing.

## Design

- **Existing tool.** The MCP tool `submit_knowledge_to_subject` already files keyed notes under any subject path, creating the subject when missing, and a repeated key adds nothing. The one change it needs is a new source kind, `book-quote`, so these sources are labelled. The call-level `origin` carries the book (for example `Yandex Books: <title>`), so notes are sent grouped by book.
- **Where it lives.** `scripts/book-quotes-import/` in this repo, TypeScript run with `node --import tsx`, started by `npm run import:book-quotes`. It calls `POST /mcp` with the MCP SDK client. The repo already has a launchd precedent: `scripts/notion-sync-agent/`.
- **Stable key** (must match `^[a-z0-9:_-]{8,80}$`, so lowercase only):
  - Yandex: `bq:ya:<book uuid>:<first 16 hex of sha256 of the quote's position marker, or of its text when it has none>`. If the API returns a quote id, use that instead of the hash.
  - LitRes: `bq:lr:<art id>:<quote uuid>`.
- **Raw text layout** (one note per quote, under 20000 characters):

  ```
  "<Book title>" by <Author, Author> (<Yandex Books | LitRes>, <YYYY-MM-DD>)

  <quote text>

  My note: <note>   (only when the owner wrote one)
  ```

- **Yandex source.** A small Python script, adapted from the-me-agent `packages/books/python/dump_library.py` (the working workarounds for the live API are documented there), run with `yandex-book-api==2.0.0` in a virtual environment kept under the PostAnki support folder. It needs the owner's Yandex OAuth token (the `y0_` token from the implicit-flow authorize link). Book title and authors come from the library listing, joined on the book's own uuid.
- **LitRes source.** A small TypeScript client that logs in with the owner's login and password, lists a book's quotes and strips the HTML to plain text, reimplemented from the-me-agent `packages/core/src/litres/` (unofficial web-reader API: login `POST /auth/login`, quotes `GET /users/me/arts/<art id>/fb3/quotes`, one request per second). That API has no known call that lists the books that have quotes, so the book ids come from a config file; the plan includes looking for such a call first.
- **Subject.** `Books` by default, set in `config.json` (non-secret: subject path, LitRes book ids, API address).
- **State.** `state.json` in the support folder: last run time, per-site outcome, counts filed and already present, last error. The check script prints it.
- **Schedule.** A LaunchAgent with `StartCalendarInterval` once a day (07:30 by default), log in `~/Library/Logs/post-anki/book-quotes.log` with timestamps, installed by `install.sh install | uninstall | check` modelled on the notion-sync-agent and mac-services scripts. A failure also raises a macOS notification.
- **One site down does not stop the other.** The run files what it fetched from each site and reports the failures at the end with a non-zero exit.

## Decisions made autonomously

- Default subject `Books`, flat, overridable in config. Reason: the earlier plan assumed the same, and the owner has not named another.
- Daily time 07:30. Reason: before the owner starts studying, and easy to change in the plist template.
- Idempotency by server key, not a local list of filed quotes. Reason: the server already guarantees it, so the job stays stateless apart from the status file.
- Yandex quote key falls back to a hash of the position marker or text. Reason: the sync code of the other repo found no reliable quote id in the API response; an edited highlight may file a second time, which is acceptable.
- New source kind instead of overloading `ai-explanation`. Reason: the kind is shown by `list_knowledge_sources`, and a book quote is not an AI answer.
- Secrets via command files, not an env file or a repo file. Reason: matches the existing send-selection convention and works with the Keychain.

## Open questions

- Does the Yandex OAuth token work from a launchd job with no browser? It is a long-lived token the Python package takes directly, so it should; unverified because it needs the owner's account.
- Is there a LitRes call that lists the books with quotes? Unverified; the config list is the fallback.
- A Mac that sleeps through 07:30 should run the job on wake (launchd coalesces missed calendar intervals); to be confirmed on the owner's Mac.

## Out of scope

Deleting quotes at the sites, the Me agent Inbox, classifying quotes (todo or action), the chat route for quotes that ask the AI a question, and a settings screen in the apps.
