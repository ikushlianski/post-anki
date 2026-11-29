# Scenarios

- The 07:30 daily run finishes: a record marked as daily appears in the history with both sites ok and the counts.
- The owner opens Admin Settings on the web, iPhone or Mac: the newest runs are listed with outcome, time and counts; opening one shows the sites, warnings and error text.
- One site is down: the record is marked partial, shows that site's error, and the other site's quotes are counted as filed.
- The Mac has no internet at the end of a run: the import still ends normally; the record is sent at the next run and then appears in the history with its original times.
- Post Anki is down for several days: records pile up on the Mac and all arrive, oldest first, once it is back.
- The owner presses Run import now on the Mac: the button shows Running straight away, and when the job ends the result appears and the new run is in the list, marked as button.
- The owner presses it when the importer is not installed: nothing starts and the screen says the importer is not installed on this Mac.
- The job cannot be started: the screen goes back to idle and says plainly that the import could not be started.
- The owner presses it while a run is already going: no second run starts and the screen keeps showing Running.
- Web and iPhone show no button; a line says import runs start from the Mac.
- An error message contains a password or token: the stored record shows it replaced, never the secret.
- No record or screen ever shows the text of a quote.
- A token that can only file knowledge cannot add run records; a token with the new scope can; it cannot read the history.
- Posting the same run twice leaves one entry.
