# Folio: auto-shelves (series and genre)

## Why
The user reads fiction for fun, usually a series at a time, and non-fiction to learn. 50 books, no collections:
sorting by hand never happened. Folio should propose the shelves and let them fix wrong guesses before anything changes.

## Decided with the user
- Fiction books go on a **series** shelf (in reading order); a novel in no series goes on a **genre** shelf
  (Fantasy, Thriller…). Non-fiction goes on **topic** shelves (Money, Psychology…). Every book also gets its
  Fiction / Non-fiction category filled in.
- A book in a series appears **only** on the series shelf, not also on its genre shelf.
- **Review first** (mockup A): one "Sort my books" sheet lists the proposed shelves with their covers under
  Fiction and Non-fiction. Tap a shelf's tick to skip it, tap a cover to leave that book out, then Make shelves.
- **New books** (mockup D): when a PDF is added and it belongs on a shelf you have (or pairs with a book you own in
  the same series), a sheet asks straight away: Add to X / Not now. It waits for an answer.

## Builder's calls (Claude)
- Sources: Apple Books search (genres) and Open Library (series subject `series:X`, and edition records like
  "A Court of Thorns and Roses, 2" for the number); the book's own "Also by" page (first 8 / last 10 pages,
  lines under "Also by …" grouped by "… Series" headings); a "(Series #2)" hint in the title or file name.
  Dropped: grouping by same author + similar titles (too easy to get wrong).
- Looked up once per book and saved on the book (`m.look`), so a second sort is instant and offline.
- A shelf needs 2+ books, unless one with the same name already exists (then it adds to it).
- Books already in a collection never move; collections are never renamed.
- One genre per book: Apple's own first genre that maps onto Folio's short list.
- Several books added at once: the review sheet with just their shelves, instead of one sheet per book.
- The new-book offer only covers series shelves and shelves that already exist, not new genre pairs.
