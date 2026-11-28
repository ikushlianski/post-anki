#!/usr/bin/env python3
"""Reads the Yandex Books library and quotes with yandex-book-api==2.0.0 and prints
{"library": [...], "quotes": [...]} as JSON on stdout. Read-only: no write calls.

Token comes from YANDEX_BOOKS_TOKEN. On failure prints {"error", "errorType"} to stderr, exit 1.

Live-API workarounds (found against a real account by the earlier sync):
1. get_my_library(limit, offset) is ignored by the live API: call library_cards with page/per_page.
2. The account id for quotes is the profile `login`, not the numeric id or yuid.
3. Book.authors is now a display string; the author list is in `authors_objects`.
4. Quote.item_uuid is a reading-position id; the real book id is quote.book.uuid, matching the
   content uuid (card.book.uuid), never the LibraryCard wrapper uuid.
"""
import json
import os
import sys

PAGE_SIZE = 100
MAX_PAGES = 200


def resolve_content(card):
    content = card.book or card.audiobook or card.comicbook
    if content is None:
        return None, None, []
    authors = [person.name for person in (content.authors_objects or []) if person.name]
    return content.uuid, content.display_title, authors


def fetch_library(client):
    from yandex_book.book.book import LibraryCard

    library = []
    seen = set()
    for page_number in range(1, MAX_PAGES + 2):
        result = client._request.get(
            f'{client.base_url}/profile/library_cards',
            params={'page': page_number, 'per_page': PAGE_SIZE},
        )
        page = LibraryCard.de_list(result.get('library_cards', []), client)
        if not page or all(card.uuid in seen for card in page):
            return library
        for card in page:
            if card.uuid in seen:
                continue
            seen.add(card.uuid)
            uuid, title, authors = resolve_content(card)
            library.append({'uuid': uuid or card.uuid, 'title': title, 'authors': authors})
    raise RuntimeError(f'Library pagination exceeded {MAX_PAGES} pages')


def fetch_quotes(client):
    profile = client.get_profile()
    account_id = profile.login if profile else None
    if not account_id:
        raise RuntimeError('Could not resolve the account id needed to fetch quotes')
    return [
        {
            'id': getattr(quote, 'uuid', None),
            'bookUuid': quote.book.uuid if quote.book else None,
            'cfi': quote.cfi,
            'content': quote.content,
            'comment': quote.comment,
            'createdAt': quote.created_at,
            'state': quote.state,
        }
        for quote in client.get_user_quotes(account_id)
    ]


def main():
    token = os.environ.get('YANDEX_BOOKS_TOKEN')
    if not token:
        print(json.dumps({'error': 'YANDEX_BOOKS_TOKEN not set', 'errorType': 'MissingTokenError'}), file=sys.stderr)
        return 1
    try:
        from yandex_book import YandexBookClient

        client = YandexBookClient(token)
        output = json.dumps({'library': fetch_library(client), 'quotes': fetch_quotes(client)})
    except Exception as error:
        print(json.dumps({'error': str(error), 'errorType': type(error).__name__}), file=sys.stderr)
        return 1
    print(output)
    return 0


if __name__ == '__main__':
    sys.exit(main())
