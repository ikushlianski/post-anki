# Architecture: two new boundaries

## 1. Mac importer to Post Anki (run record post)

- Direction: the importer on the Mac calls Post Anki over HTTPS. Post Anki never calls the Mac.
- Contract: one run record (see spec.md), validated strictly on both sides from one shared schema.
- Auth: a Post Anki token with the `import-runs:write` scope. Reading is a different caller (the apps, signed in as the owner).
- Ownership: the importer owns building, cleaning and queueing the record; the server owns storage and the read list. The queue lives in the support folder on the Mac and is the only copy of an unsent record.
- Failure rule: the post is best effort. Its failure is logged and retried at the next run; it never changes the import result.
- Idempotency: the record's runId.

## 2. Mac app to local importer (button trigger)

- Direction: the Mac app asks the installed launchd job to start, through a marker file plus `launchctl kickstart`. The app does not run the script itself and does not need the repo path.
- State the app reads: `running.json` (running or not) and `state.json` (last result) in the support folder.
- Requires an unsandboxed Mac build (true for the default build; the optional sharing-suffix build is sandboxed and shows the button as unavailable).
- Ownership: run.sh owns the trigger decision, the marker consumption, the running file and the one-run-at-a-time lock; the app only writes the marker and reads the two files.
