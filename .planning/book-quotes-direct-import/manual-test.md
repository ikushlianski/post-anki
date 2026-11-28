# Book quotes direct import: manual test

1. Create the four command files (see scripts/book-quotes-agent/README.md) under ~/Library/Application Support/PostAnki/book-quotes/, mode 600.
2. `npm run import:book-quotes -- --dry-run`: lists up to 10 quotes (key, book, first 60 characters), sends nothing.
3. `npm run import:book-quotes`: files up to 10 quotes with no subject; in Post Anki they appear as pending sources with a suggested subject to accept.
4. Run again: nothing new is filed until the next 10 are due; the status file shows remaining unfiled.
5. `scripts/book-quotes-agent/install.sh install`, then `check`: agent loaded, daily 07:30. Put the Mac to sleep over 07:30 and note whether the job runs on wake.
6. Confirm nothing was removed at Yandex Books or LitRes.
7. Break one site's secret: the other site still files; a notification appears.
