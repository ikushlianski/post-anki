# Book quotes agent

A macOS LaunchAgent that runs `npm run import:book-quotes` once a day at 07:30. Each run fetches highlights from Yandex Books and LitRes and files new ones into the production Post Anki as raw knowledge, at most `dailyLimit` (default 10) per day, oldest first. Post Anki classifies each quote into a subject. Repeated runs add nothing, because every quote has a stable key.

A Mac that sleeps through 07:30 runs the job once on wake. A run missed because the Mac is off is not replayed.

## Nothing is deleted at the source

The importer only reads from Yandex Books and LitRes. It never deletes or edits a quote, a book or a note at either site, and a test fails if a source client gains a delete call.

## Install

```sh
scripts/book-quotes-agent/install.sh install
```

This writes `~/Library/LaunchAgents/com.postanki.book-quotes.plist` and loads it. It does not run the import at install time. The first run happens at the next 07:30, or by hand (see Manual run).

## Command files for secrets

All files live in `~/Library/Application Support/PostAnki/book-quotes/` and have mode 600. Each file holds one line: a command that prints the secret on standard output, for example a command that reads it from the login Keychain. The importer refuses a missing, empty or non-600 file and never writes a secret to argv or the log. This is the same convention as `docs/send-selection-to-post-anki.md`.

| File | Secret |
| --- | --- |
| `yandex-token-command` | Yandex OAuth token (the `y0_` token from the implicit-flow authorize link) |
| `litres-login-command` | LitRes login |
| `litres-password-command` | LitRes password |
| `postanki-token-command` | Post Anki token (`pat_...`) with the `knowledge:write` scope for filing quotes and the `import-runs:write` scope for run history, created under Admin Settings, API tokens |

Example for one file:

```sh
cd "$HOME/Library/Application Support/PostAnki/book-quotes"
printf '%s\n' '<command that prints the Yandex token>' > yandex-token-command
chmod 600 yandex-token-command
```

The Yandex Books source needs `python3`; the first run creates a virtual environment in the same folder and installs `yandex-book-api==2.0.0` there.

## config.json

Optional file `~/Library/Application Support/PostAnki/book-quotes/config.json`. It holds no secrets. A missing file uses the defaults.

| Field | Default | Meaning |
| --- | --- | --- |
| `--api-url` flag | `https://postanki.ilya.online` | Only the explicit flag changes the address (https, or http for localhost); config.json cannot |
| `litresBookIds` | `[]` | LitRes art ids (digits, as strings) whose quotes are fetched; LitRes has no known call that lists books with quotes |
| `dailyLimit` | `10` | New quotes filed per run, 1 to 100 |

```json
{ "litresBookIds": ["12345678"], "dailyLimit": 10 }
```

## Manual run

```sh
scripts/book-quotes-agent/run.sh
```

or `npm run import:book-quotes` from the repo root. `run.sh` writes the log and shows the failure notification; the npm command prints to the terminal.

## Dry run

```sh
scripts/book-quotes-agent/run.sh --dry-run
```

Prints what would be filed, sends nothing to Post Anki, does not need the Post Anki token file, and does not update the status file. The dry-run output contains the quote text, so it lands in the log file of that run.

## Status and log

```sh
scripts/book-quotes-agent/install.sh check
```

Prints the last run time, the outcome per site, counts filed and already present, remaining unfiled, the last error, and whether the agent is loaded. The log is `~/Library/Logs/post-anki/book-quotes.log`, each line timestamped in UTC. A non-zero exit raises a macOS notification with a fixed message that holds no secret and no quote text.

## Run history

Every real run (not a dry run) builds one record and posts it to `POST /import-runs` of Post Anki: trigger (`daily` or `button`), start and end time, outcome (`success`, `partial`, `failed`), per-site result, counts filed, already present, skipped, failed and remaining, warnings and an error text. The record holds no quote text, book text or secret; every text is cleaned of secrets and cut to the server limits. The Post Anki token needs both `knowledge:write` and `import-runs:write`; without the second one the post is refused and the record stays queued.

The post never changes the result of the import: a failed post is logged and ignored, and the exit code stays what the import itself returned.

### Pending queue

Each record is first saved as a file in `~/Library/Application Support/PostAnki/book-quotes/pending-runs/`, then every file is sent oldest first with a 15 second timeout per post. A file is removed after the server accepts it (a repeated `runId` is stored once). Files that could not be sent wait for the next run. The queue keeps at most 100 files; the oldest is dropped with a log line.

### Trigger marker

`run.sh` decides the trigger. If the file `trigger-button` exists in the support folder, it is moved away at once and the run counts as `button`; otherwise it counts as `daily`. The Mac app writes this file and then starts the installed job with `launchctl kickstart gui/$(id -u)/com.postanki.book-quotes`. `run.sh` passes `--trigger daily|button` to the importer.

### Running marker

While a run works, `run.sh` keeps `running.json` in the support folder with the trigger, the start time and the process id, and removes it when the run ends. A second `run.sh` that finds a live run logs a refusal and exits 0 without starting; a `running.json` left by a dead process is replaced. A button press during a running import is consumed and does nothing.

## Change the time

Edit `Hour` and `Minute` in `com.postanki.book-quotes.plist`, then run `install.sh install` again.

## Remove everything

```sh
scripts/book-quotes-agent/install.sh uninstall
rm -rf "$HOME/Library/Application Support/PostAnki/book-quotes"
rm -f "$HOME/Library/Logs/post-anki/book-quotes.log"
```

The first command unloads the agent and removes its plist. The second removes the command files, config, status file, filed-keys list and the Python environment. Quotes already filed in Post Anki stay there; nothing at Yandex Books or LitRes is touched.
