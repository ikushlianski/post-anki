# book-quotes-direct-import

## mac-run-now-button

### Scope
- Work happens in apps/ios Sources/PostAnkiMac. A Run import now button on the Mac that starts the installed importer and shows running state and result.
- Out of scope: iPhone and web buttons, and any change to the importer.

### Goal
- On the Mac the owner presses Run import now, sees Running at once, then the result, or a plain message when the importer is not installed.

### Criteria
- [ ] Pressing the button shows Running immediately and starts the installed importer with the button trigger.
- [x] If the importer is not installed no run starts and the screen says so.
- [x] If the start fails the screen returns to idle and says it could not be started.
- [x] While a run is going the button is disabled and shows Running, also when the run was started by the daily job.
- [x] When the run ends the result shows and the history refreshes.
- [ ] The Mac app builds and tests pass, and a dev copy is relaunched.

### Coding tasks
- [ ] Add tests for the launcher states (not installed, started, failed) and the running state, then build, run the Mac tests and relaunch the dev copy.
- [x] Add the Run import now button into the history section's action slot with immediate Running state, polling of running.json and state.json, rollback message on a failed start and a refresh of the history when the run ends.
- [x] Add a Mac-only launcher that finds out whether the agent is installed, writes the trigger-button marker, runs launchctl kickstart for the user domain and reports why it could not start.

### Notes
- Owns apps/ios/Sources/PostAnkiMac and its tests. Depends on importer-run-reporting and run-history-apple.


## run-history-apple

### Scope
- Work happens in apps/ios Sources/Shared and Packages/PostAnkiAPI. A read-only run history section in the shared Admin settings screen for iPhone and Mac, with a slot the Mac can fill with an action.
- Out of scope: The Mac button itself, and the server.

### Goal
- The iPhone and Mac Admin settings screen lists past import runs read-only, with a place for the Mac to add its Run now action.

### Criteria
- [x] Runs are listed newest first with outcome and counts, and each opens to sites, warnings and error text.
- [x] The iPhone shows a line that runs start from the Mac and no button.
- [x] Loading shows the last loaded list at once and refreshes in the background; a failed load says so plainly.
- [x] The token scope list in the app tolerates the new scope.
- [x] Package tests pass and the iOS and Mac targets build.

### Coding tasks
- [x] Add model tests, then build the iOS and Mac targets.
- [x] Add a shared run history section with a model, list and details to the Admin settings screen, an optional action slot, and the iPhone-only line that runs start from the Mac.
- [x] Add the run record models and an API call for GET /import-runs to Packages/PostAnkiAPI, plus the new scope case in the token models, with package tests.

### Notes
- Owns apps/ios/Packages/PostAnkiAPI, apps/ios/Sources/Shared and apps/ios/Sources/PostAnkiIOS. Depends on run-record-api.


## run-history-web

### Scope
- Work happens in apps/web. A read-only run history list in the web Admin settings page with a line saying runs start from the Mac.
- Out of scope: A run button, and the server.

### Goal
- The web Admin settings page lists past import runs read-only with outcome and details and says runs start from the Mac.

### Criteria
- [x] Runs are listed newest first with trigger, time, outcome and counts, and each opens to sites, warnings and error text.
- [x] An empty history and a failed load each show a plain message, and the rest of the page still works.
- [x] There is no button that starts a run.
- [x] Web tests and type check pass.

### Coding tasks
- [x] Add component tests for the list, the details, the empty state and the failed load.
- [x] Add a server function and a read-only run history section under apps/web/src/run-history and mount it in the admin settings route, with the runs-start-from-the-Mac line.

### Notes
- Owns apps/web/src/run-history and apps/web/src/routes/admin-settings.tsx. Depends on run-record-api.


## importer-run-reporting

### Scope
- Work happens in scripts/book-quotes-import and scripts/book-quotes-agent. The importer builds, cleans, queues and posts a run record; run.sh passes the trigger and tracks the running state.
- Out of scope: The server, the screens, and any delete or change at Yandex Books or LitRes.

### Goal
- Every real import run, daily or by button, ends with a cleaned run record sent to Post Anki or kept on the Mac for the next run, and the import result never depends on the post.

### Criteria
- [x] The record has the trigger, start and end time, per-site outcome, filed, skipped, already present, failed, remaining and warnings, and no quote text.
- [x] A secret in an error or warning never reaches the record, the queue or the log.
- [x] When the post fails the exit code is unchanged and the record is sent first at the next run, oldest first.
- [x] run.sh sets the trigger to button when the marker file exists and daily otherwise, and refuses a second run at the same time.
- [x] A dry run posts and queues nothing.
- [x] The source clients still have no delete call and the existing read-only test passes.
- [x] Importer tests and type check pass.

### Coding tasks
- [x] Add co-located tests for the record, redaction, queue retry, unchanged exit code on a failed post and no post on a dry run.
- [x] Change run.sh to pick the trigger from the trigger-button marker file, pass it to the importer, write and remove running.json, and refuse a second concurrent run; update the agent README.
- [x] Add a pending-runs queue in the support folder and a poster that sends queued records oldest first with a 15 second timeout, ignores failures, and keeps at most 100 files.
- [x] Make the import count skipped and failed quotes, and have main.ts take a trigger flag, note the start time, and build the run record from the run result with every text cleaned by the existing secret cleaner.

### Notes
- Owns scripts/book-quotes-import and scripts/book-quotes-agent. Depends on run-record-api.


## run-record-api

### Scope
- Work happens in apps/api and packages/shared. Store one record per importer run behind an authenticated write endpoint with its own token scope, and a read endpoint for the owner.
- Out of scope: The importer, the screens, applying the migration, and any change to scope checks of other routes.

### Goal
- The server stores one run record per importer run, accepts it only with the new token scope, and lists the newest runs for the signed-in owner.

### Criteria
- [x] A record posted with the import-runs write scope is stored once, and posting the same run again stores nothing new.
- [x] A token without the scope, and the knowledge-write token alone, are refused on the write endpoint.
- [x] The read endpoint returns the newest runs and refuses scoped tokens.
- [x] A record with an unknown field, such as quote text, is refused.
- [x] A migration for the table is generated and committed but not applied.
- [x] API type check and the touched tests pass.

### Coding tasks
- [x] Add co-located tests for scope refusal, repeat post, unknown field refusal, newest-first listing and scoped-token refusal on read.
- [x] Add POST /import-runs, which needs the new scope and stores a record once per runId, and GET /import-runs for the newest runs, owner only; register both routes.
- [x] Add the import_runs table to the schema and generate its migration with the db:generate script in apps/api; do not apply it.
- [x] Add the strict run record schema to packages/shared and the import-runs:write scope to the shared scope list, and update the web token form label for the new scope.

### Notes
- Owns apps/api/src/import-run, apps/api/src/db/schema.ts, apps/api/src/db/migrations, apps/api/src/router-table.ts, apps/api/src/router.ts, apps/api/src/api-server.ts, packages/shared/src/import-run.ts, packages/shared/src/api-token.ts and apps/web/src/admin-settings/api-tokens-section.tsx.


## me-agent-removal

### Scope
- Work happens in /Users/ikushlianski/webdata/ilya-projects/the-me-agent, not this repo.
- Remove every Yandex Books and LitRes quote or book import from the Me agent, since Post Anki now imports them directly.
- Out of scope: Any unrelated Me agent feature, and deleting quotes at the source sites.

### Goal
- The Me agent no longer imports Yandex Books or LitRes quotes or books in any form, and the rest of the Me agent builds and passes its tests.

### Criteria
- [ ] No Yandex or LitRes sync, client, shell-out, schedule, setting, route, Inbox item, Citations page button, doc or test remains in the Me agent
- [x] Database tables for these sources are dropped only by a generated migration that is not applied
- [ ] The Me agent type check and its tests pass
- [x] Everything the new Post Anki importer needs was already ported before deletion

### Coding tasks
- [x] Generate, but never apply, a migration that drops the tables used only by these imports; run the Me agent type check and its tests, and commit locally in that repo.
- [x] In the Me agent repo, find every file, setting, schedule, route, UI button, Inbox source, doc, test and env example line tied to the Yandex Books and LitRes sync, list them, and remove them while keeping unrelated features working.

### Notes


## book-quote-source-kind

### Scope
- Work happens in apps/api and packages/shared.
- Let the existing MCP submit tools label a source as a book quote, so quotes show their own kind in the knowledge sources list.
- Out of scope: Any change to how notes are keyed, filed or turned into cards.

### Goal
- A client with the knowledge-write token can file keyed notes marked as book quotes, and they are stored and listed with the book-quote kind.

### Criteria
- [x] A note filed with source kind book-quote is stored as a pending knowledge source with that kind and its origin.
- [x] Filing the same key twice still creates one source.
- [x] The existing ai-session and ai-explanation kinds and calls with no kind behave as before.
- [x] A token without the knowledge-write scope is still refused.

### Coding tasks
- [x] Add co-located tests for the new kind next to the existing submit-knowledge tests: stored kind, repeat key adds nothing, unchanged old kinds, scope refusal. Update docs/send-to-post-anki-skill.md with the new kind.
- [x] Add the book-quote kind to the allowed source kinds of the MCP submit tools and to the shared source kind list, and make sure the knowledge sources list and the web and app screens show or tolerate it.

### Notes
- Owns apps/api/src/mcp/knowledge-provenance.ts, the submit-knowledge tools and their tests, and the shared source kind list in packages/shared.

## book-quotes-importer

### Scope
- Work happens in scripts/book-quotes-import and a root npm script.
- A command fetches Yandex Books and LitRes quotes, builds a stable key and the raw text for each, and files them through the Post Anki MCP tool submit_knowledge_to_subject under the subject Books.
- Out of scope: Deleting quotes at the sites, classifying quotes, and the daily schedule.
- Out of scope: Deleting quotes at the source sites and any Me agent change.

### Goal
- Running npm run import:book-quotes files every new Yandex Books and LitRes quote into production Post Anki once, and running it again adds nothing.

### Criteria
- [x] Each quote becomes one note with the key bq:ya:<book>:<hash> or bq:lr:<art>:<quote id>, lowercase and 8 to 80 characters.
- [x] The note text has the book title, authors, site, date, the quote and the owner's own note when there is one.
- [ ] A second run reports every quote as already present and creates nothing.
- [x] A dry run prints the notes and sends nothing.
- [x] When one site fails the other site is still filed, the failure is written to the status file and the exit code is not zero.
- [ ] No secret appears in the repo, the log or the status file, and the target address defaults to https://postanki.ilya.online.
- [x] Nothing is ever deleted at either site.

### Coding tasks
- [x] Look first for a LitRes call that lists the books that have quotes (the web reader's own requests); if none is found, read the book ids from the non-secret config file in the PostAnki support folder and say so in the docs.
- [x] Write the pure parts with co-located tests: the key builders, the HTML-to-text cleanup, the raw-text layout, the grouping of notes by book and the 20000-character cap.
- [x] Write the LitRes client (login, quotes per book, one request per second, 30-second timeout) with tests against a fake HTTP server.
- [x] Write the Yandex fetch: a Python script adapted from the Me agent's dump_library.py with its pinned package version, a virtual environment under the support folder, and a TypeScript wrapper that reads its JSON and reports an unauthorized token plainly.
- [x] Write the MCP client step that calls submit_knowledge_to_subject per book with origin set to the site and title, reads the created and already-present counts, and writes the status file. Secrets come from one-line command files with mode 600; add the dry-run flag and the npm script import:book-quotes.

### Notes
- Owns scripts/book-quotes-import and the import:book-quotes entry in the root package.json. Depends on book-quote-source-kind for the live check only.

## book-quotes-schedule

### Scope
- Work happens in scripts/book-quotes-import.
- A LaunchAgent runs the import every day on the Mac, with an install, uninstall and check script, a log file and a visible failure signal.
- Out of scope: The importer itself.
- Out of scope: Running anywhere but the owner's Mac.

### Goal
- After one install command the Mac runs the book quote import every morning, and a failed run shows a notification and can be read with the check command.

### Criteria
- [ ] install.sh installs and loads a LaunchAgent that starts the import daily at 07:30 and uninstall.sh removes it.
- [x] check prints whether the agent is loaded, the last run time, the counts and the last error from the status file.
- [x] A failed run raises a macOS notification and leaves a non-zero exit in the log.
- [x] The log is under the user's Library Logs folder and holds no secret.
- [x] A written doc explains the install, the three secret command files, the config file and the manual run.

### Coding tasks
- [x] Add the LaunchAgent template, run.sh, install.sh, uninstall.sh and check, modelled on scripts/notion-sync-agent and scripts/mac-services, with a daily StartCalendarInterval and logs in the user's Library Logs folder.
- [x] Add the failure notification and status read-out, and test run.sh with the dry-run flag on this Mac without installing the agent into the real launchd domain until the owner confirms.
- [x] Write the docs: install, the Yandex token, LitRes login and Post Anki token command files, the config file, the manual run and how to remove everything.

### Notes
- Owns the launchd files and docs inside scripts/book-quotes-import. Depends on book-quotes-importer.

