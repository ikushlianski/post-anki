# book-quotes-direct-import

## me-agent-removal

### Scope
- Work happens in /Users/ikushlianski/webdata/ilya-projects/the-me-agent, not this repo.
- Remove every Yandex Books and LitRes quote or book import from the Me agent, since Post Anki now imports them directly.
- Out of scope: Any unrelated Me agent feature, and deleting quotes at the source sites.

### Goal
- The Me agent no longer imports Yandex Books or LitRes quotes or books in any form, and the rest of the Me agent builds and passes its tests.

### Criteria
- [ ] No Yandex or LitRes sync, client, shell-out, schedule, setting, route, Inbox item, Citations page button, doc or test remains in the Me agent
- [ ] Database tables for these sources are dropped only by a generated migration that is not applied
- [ ] The Me agent type check and its tests pass
- [ ] Everything the new Post Anki importer needs was already ported before deletion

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

