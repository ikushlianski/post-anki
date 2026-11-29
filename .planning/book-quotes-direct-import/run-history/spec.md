---
state: confirmed
---

# Book quotes import: run history and Run now

## What changes for the owner

Every time the quote import runs, on the daily schedule or from the Mac button, Post Anki keeps a short record of that run: when it started and ended, whether each site worked, how many quotes were filed, skipped, already there or failed, how many are still waiting, and any warning or error. The record never contains quote text.

Admin Settings on the web, the iPhone and the Mac gets a read-only list of these runs, newest first, each opening to its details. On the Mac only, a Run import now button starts the import. It shows Running at once, then the result. If the importer is not installed on the Mac, the button says so in plain words. On the web and iPhone the screen says that runs start from the Mac.

If Post Anki cannot be reached when a run ends, the import itself still counts as done. The record waits on the Mac and is sent with the next run.

## Rules

- The importer stays read-only against Yandex Books and LitRes. Nothing is deleted or changed at either site, and the new code adds no call that does.
- A record never holds quote text, book text, or any secret. Error and warning text is cleaned of secrets before it leaves the Mac, and the server accepts only the fields of the contract below.
- A failed post never fails the import and never changes its exit code. Unsent records are kept on the Mac and sent, oldest first, at the start of the next run.
- Sending the same record twice stores it once.
- Only a token with the new run-history write scope can add records. Reading is for the signed-in owner only.
- The history screen is read-only. Dry runs are not recorded.
- The Mac button is the only way to start a run from the apps. It starts the installed daily job; it does not run any script from a path the app guesses.
- Optimistic by default: pressing Run import now shows Running immediately; if the start fails the screen goes back and says plainly that the import could not be started. The history list is data the owner did not change, so it shows what was last loaded and refreshes in the background.
- Database change: a migration is generated and committed, never applied by this work.

## Design

Two new boundaries (see architecture.md): the Mac posts a record to the server, and the Mac app triggers the installed importer.

**Run record (data contract).** One record per run, built by the importer at the end of the run from the same numbers that go to the local status file.

| Field | Meaning |
| --- | --- |
| runId | UUID made on the Mac at run start; the idempotency key |
| trigger | `daily` or `button` |
| startedAt, endedAt | ISO timestamps with offset |
| outcome | `success` (nothing failed), `partial` (one site or some quotes failed), `failed` (nothing worked or the run crashed) |
| sites | list of `{ site, ok, fetched, error }`; error is redacted text or null |
| filed | notes newly created at Post Anki |
| alreadyPresent | notes Post Anki already had |
| skipped | quotes dropped for invalid fields or key |
| failed | quotes whose batch could not be filed |
| remainingUnfiled | quotes still waiting for a later day |
| warnings | list of redacted strings, each at most 500 characters, at most 50 |
| errorText | redacted string or null, at most 2000 characters |

The server schema is strict: unknown fields are refused, so quote text cannot be added by accident. Counts are whole numbers, 0 or more.

**Server.** A new table keeps one row per runId plus the posted time. `POST /import-runs` takes one record and needs the new scope `import-runs:write` (or full access); a repeated runId returns the stored row with 200. `GET /import-runs?limit=` returns the newest runs and refuses scoped device tokens (owner session or full secret only). The write route must check the scope itself because the server's token check lets any active token through to any REST route and only the MCP tools check scopes today.

**Importer.** main.ts records the start time and trigger, builds the record after the run (runImport also counts skipped and failed quotes), cleans every string with the existing secret cleaner, saves it as a file in a `pending-runs` folder of the support folder, then sends the whole folder oldest first with a 15 second timeout per post, deleting each file on success. Any send problem is logged and ignored. The queue keeps at most 100 files; the oldest is dropped with a log line. The token is the existing Post Anki token command file, so the owner's token needs both scopes (a second token command file is not needed).

**Trigger.** run.sh decides the trigger: `button` when the marker file `trigger-button` exists in the support folder (it moves the file away atomically), otherwise `daily`; it passes `--trigger` to the importer. run.sh also writes `running.json` (trigger, start time) while it works and refuses to start a second run at the same time.

**Mac button.** The Mac build is not sandboxed (`apps/ios/Config/PostAnkiMac.entitlements` sets the sandbox off), so the app can write the marker file and run `launchctl kickstart gui/<uid>/com.postanki.book-quotes`. This starts the installed agent, whose program is run.sh. The app shows Running while `running.json` exists, then reads the local status file for an instant result and refreshes the history. Not installed means the agent plist is absent or launchd does not know the label.

## Decisions made autonomously

- Button starts the installed launchd job through a marker file, not a direct script run. Reason: the app does not know where the repo is, the job already has the right environment, and the same path works for both triggers.
- Records go over plain REST, not the MCP tool. Reason: they are not knowledge notes, and a separate scope keeps the knowledge-write token narrow.
- New scope `import-runs:write` instead of reusing knowledge-write. Reason: the owner asked for its own scope; the same token can carry both scopes.
- `runId` made on the Mac, upsert on it. Reason: retries from the queue must not duplicate.
- A generic table name `import_runs` with an `importer` column set to `book-quotes`. Reason: avoids a rename if another importer reports later; costs one column.
- Dry runs are not recorded. Reason: they send nothing and would clutter the history.
- No user column. Reason: single-owner app, and the token carries no user in the request context.
- History shows the newest 50 runs, no paging or filters. Reason: minimal scope.

## Open questions

- Can launchd kickstart the job while a scheduled run is idle with no extra permission prompt? Expected yes for a user agent in the user's own domain; to confirm on the owner's Mac.
- Should the existing REST routes refuse scoped device tokens broadly? Today any active token reaches them. Out of scope here; the new routes guard themselves.
- Retention: runs are kept forever (about one row a day). Revisit if the button gets heavy use.

## Out of scope

Deleting quotes at the sites, starting runs from web or iPhone, editing or deleting records, notifications from the server, and history for other jobs.
