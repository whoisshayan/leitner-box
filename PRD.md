# PRD — Leitner Box

## 1. The product at a glance

A single-page app (React + TypeScript) for reviewing flashcards with the Leitner box method. Every card sits in one of five boxes;
a correct answer moves the card one box forward and a wrong answer sends it back to box 1. The next review time is computed from
the new box. There is no server and all data stays in the browser's `localStorage`.

| Page | Route | Purpose |
| --- | --- | --- |
| Decks | `#/decks` | List, create, rename, delete |
| Flashcards | `#/decks/:deckId` | Cards of one deck, cloze cards, start a review or a written test |
| Study sessions | `#/study` | Unfinished session, start a session for any deck, history |
| Session | `#/study/session` | The session itself; navigation is hidden to keep the focus on the card |
| Result | `#/study/results/:id` | Result of one session from the history |
| Written test | `#/decks/:deckId/quiz` | Independent practice (bonus) |
| All cards | `#/cards` | Search and filter |
| Settings | `#/settings` | Test mode, JSON import/export, backup, delete data |

The navigation bar (decks, study sessions, all cards, settings) is at the top on desktop and at the bottom on mobile.

## 2. Terms

| Term | Meaning |
| --- | --- |
| Deck | Unique id + unique name; has many cards |
| Flashcard | Id, question, answer, deck id, box 1 to 5, next review time (+ last review time) |
| Cloze note | A text with `[[...]]` that has one card for each of its blanks |
| Due | A card with `nextReviewAt <= now` |
| Unfinished session | A session that was started and whose result is not recorded yet; at most one at any time |
| Test mode | Review intervals are counted in minutes instead of days |

## 3. Features and "done" criteria

### 3.1 Decks
- Create, view, rename and delete. For each deck the list shows the total cards, the due cards and the number of cards in each box.
- **Done when:**
  - an empty or whitespace-only name is rejected and the error appears under that field;
  - a duplicate name is rejected; names are compared with one shared function (extra spaces, English letter case, Arabic forms of
    yeh/kaf and the zero-width non-joiner make no difference) and a deck being edited is not compared with itself;
  - deleting, after the user confirms, also removes the deck's cards, cloze notes and unfinished session;
  - a card created just now is immediately counted as due (the time is read when the user acts, not from an old tick).

### 3.2 Flashcards
- Inside each deck: add, view, edit and delete cards.
- **Done when:** an empty question or answer (after trimming) is not accepted; a new card is in box 1 and due at once;
  editing a card's text does not change its box or review time; deleting asks for confirmation; the URL of a deck that does not
  exist shows a "not found" page.

### 3.3 Storage
- Three keys: `leitner:v1:data` (decks, cloze notes, cards and the unfinished session — they refer to each other, so they are saved
  with one atomic `setItem`), `leitner:v1:settings` and `leitner:v1:history`. Every change is saved automatically and nothing is
  lost when the page is closed and reopened.
- Stored data is untrusted input and goes through a single validation path (shared with JSON import):

| Case | Behaviour on load |
| --- | --- |
| Key does not exist (first run) | Default data, no error message |
| Incomplete JSON or wrong top-level type | That key becomes empty/default, backup + message |
| Card without a box or with an invalid box (`"3"`, 0, 6, 2.5) | Box 1 and due now |
| Invalid review time (NaN, Infinity, outside the Date range) | Box kept, due now; a time more than 16 days ahead is limited to 16 days |
| No `kind` but has a question and an answer | Treated as a basic card |
| Empty question/answer, unknown kind, deck does not exist | Card is dropped |
| Duplicate id or name | The first one stays / the later name gets a "(2)" suffix |
| Invalid cloze text, or a card whose blank is not in the text | The note or the card is dropped |
| Session whose deck does not exist or that has no cards | Session is dropped |
| Invalid setting or history entry | That field becomes the default / that entry is removed |

- **Done when:** every row of the table above has a unit test; if anything was repaired or removed, the raw copy of all keys is saved
  together in `leitner:v1:backup` and a dismissible message is shown; if `localStorage` is unavailable or full, the app works in
  memory and the "not saved" message stays until the next successful save; a change made in another tab (the `storage` event)
  updates this tab; an ErrorBoundary at the top level prevents a blank page.

### 3.4 Leitner rules
Box intervals: 1, 2, 4, 8, 16 (days; minutes in test mode). Next review time = moment of the answer + interval of the **new box**.

| Current box | Correct answer → new box / interval | Wrong answer → new box / interval |
| :---: | :---: | :---: |
| 1 | 2 / 2 | 1 / 1 |
| 2 | 3 / 4 | 1 / 1 |
| 3 | 4 / 8 | 1 / 1 |
| 4 | 5 / 16 | 1 / 1 |
| 5 | 5 / 16 | 1 / 1 |

- **Done when:** the rules live in a module without React and a table-driven test checks exactly this table for days and minutes.
  The table or the test is never changed to make the code pass. Running out of time in timed mode follows the "wrong answer" column.

### 3.5 Settings
- Choice of interval unit: days (normal) or minutes (test mode); the table of intervals in the current unit is shown next to it.
- **Done when:** the choice is saved and survives a reload; an invalid value falls back to days; in test mode a "test mode" badge is
  visible in the header; when the unit changes, the next review of every card reviewed before is recomputed as "last review time +
  interval of its box in the new unit" (cards never reviewed stay due), so test mode can be tried immediately.

### 3.6 Study session
- The deck page and the study page have two buttons for each deck: normal review and timed review. A session contains only the due
  cards of that deck, oldest review time first (ties by creation time, then id). The list of cards is fixed when the session starts.
- States and transitions (the only possible ones):

| State | Active buttons | Transition |
| --- | --- | --- |
| Question | "Show answer" (Space), "End session" | Show answer → Answer state |
| Answer | "I didn't know it" (1), "I knew it" (2), "End session" | Record answer → Question of the next card, or Finished |
| Finished | "View result", "Undo last answer" (normal only) | View result → saved to history, result page |

- **Done when:**
  - a deck without cards → "this deck has no cards"; no due cards → the session does not start and the time of the nearest next review is shown;
  - these checks run before any question is asked; if another deck has an unfinished session, it is ended after the user confirms
    (and recorded in the history) and the new session starts; for the same deck a "resume session" button is shown;
  - during the session: "card n of total" and the number of correct and wrong answers; total = answered + remaining cards that still exist;
  - after every answer the card and the session are saved together; ending early is possible and unanswered cards are left untouched;
  - a reload continues the session with the same statistics from the same unanswered card (question side);
  - every answer carries its session and card id and is ignored if that card is no longer the current one; a double click on an answer
    button changes only one card and the next card stays on its question side (the second click has no effect on its "Show answer" button);
  - result page: correct, wrong, success rate (correct ÷ answered; "—" with zero answers), duration (from the start until the result is
    recorded), number of cards whose box changed and, in timed mode, the number of timeouts. The result id is the session id, so
    recording it twice creates no duplicate; the history keeps at most 100 entries.

### 3.7 Timed mode
- 15 seconds for each card, from showing the question until the answer is recorded (showing the answer does not stop the clock).
  The last 5 seconds show a warning with colour and text (not only motion).
- **Done when:**
  - time is measured with a deadline and the real clock, not by counting ticks; the end of the time is a `setTimeout`, checked again
    on `visibilitychange`/`pageshow`;
  - a click that arrives at or after the deadline is recorded as a timeout, and the recorded time of a timeout is the deadline itself;
  - if the time of a card that was seen runs out in a hidden tab, only that card is recorded as wrong, and the next card's time does
    not start until the page is visible;
  - two fast clicks, or a click together with the end of the time, record only one answer;
  - after a reload the current card starts again from 15 seconds; no timer or listener stays alive after leaving the page or moving to another card.

### 3.8 All cards: search and filter
- Live search in the question or answer (for cloze cards: the full text and the answer), a status filter (all / due / not due) and a
  deck filter; all of them work together.
- **Done when:** English search is case-insensitive and uses the same shared normalization function; the result is always derived from
  the full list with `useMemo` and never replaces it in state; clearing the filter brings back all cards; the search and filter values
  stay in the URL (without filling the browser history) and an invalid value in the URL falls back to the default; "no results" has a
  button to clear the filters.

### 3.9 JSON import and export
- Export: a `leitner-box-YYYY-MM-DD.json` file with `format`, `version`, decks, cloze notes and cards (with box and review time).
- Import has two steps: (1) full validation of the file, independent of the current data; (2) the user chooses:
  - "Replace everything" — with confirmation; the unfinished session is dropped; the history stays.
  - "Add to current data" — all ids are created anew and the references rewritten; a duplicate name gets a "(2)" suffix; the unfinished session stays.
- **Done when:** a file larger than 2 MB, invalid JSON, an unknown format/version, a card without a deck, a box outside 1..5, an
  invalid time, a duplicate id or name inside the file, or an inconsistent cloze text rejects the whole file with a clear message and
  changes nothing in the current data; the import is also rejected if there is not enough storage for it; a file exported by this app
  can be imported again without errors in both modes (round-trip test); a "reading" state is shown while the file is being read.

### 3.10 User interface
- The UI is Persian and right-to-left (its labels are quoted in this document in English translation); card texts use `dir="auto"`;
  the Vazirmatn font is bundled locally (no CDN).
- **Done when:**
  - there is no horizontal scrolling at a width of 320 pixels and the navigation bar reaches every section;
  - the empty states (no decks, deck without cards, no due cards, no search results, no history), errors (corrupted data, failed save,
    invalid file, not found) and loading states (pages with `React.lazy`, reading a file) each have their own display;
  - colours, spacing and font sizes come only from the variables in `src/styles/tokens.css`; dark mode follows the system setting;
  - the only effect is the card flip when the answer is shown; the answer buttons are active at once, not after the animation ends;
    with `prefers-reduced-motion` nothing moves;
  - shortcuts use `KeyboardEvent.code` (so they also work with a Persian layout): Space, 1, 2, Ctrl+Z, Ctrl+Y; key repeat and text
    fields are ignored.

### 3.11 Cloze cards
- The user enters a text such as "The capital of Iran is [[Tehran]]"; a separate card is created for each `[[...]]`. The question of each
  card shows its own blank as `[…]` (the other blanks as normal text) and its answer is the text inside the blank, revealed in the
  sentence when the answer is shown.
- The text is stored once, in the cloze note, and the questions/answers of the cards are always generated from it.
- Identity of a blank = the text inside it after normalization. Two blanks with the same text are not allowed in one note (otherwise
  the question of one would give away the answer of the other).
- **Done when:**
  - an empty text, a text without a blank, an unclosed `[[`, an unmatched `]]`, and a nested, empty or duplicate blank are each
    rejected with a specific message;
  - editing the text: a new blank gets a card in box 1 that is due, the card of a removed blank is deleted, and the other cards keep
    the same id, box and review time. Examples: moving blanks or changing the text around them → no card changes; changing letter
    case → the card stays; fixing a typo inside a blank → delete + add (before saving, the form shows how many cards will be new and removed);
  - deleting one cloze card turns its blank into normal text; if it was the last blank, the whole note is deleted; the kind of a card
    (basic/cloze) does not change after it is created.

### 3.12 Bonus: Undo / Redo
- Only in a normal session. Undo takes back the last answer: the card's box, next review time and last review time and the session
  statistics return to what they were, and the same card is shown on its question side. Redo applies the same answer again with the same result.
- **Done when:** recording a new answer after Undo clears Redo; in timed mode the buttons are disabled and the reducer also refuses the
  request; the Undo/Redo history lives only in memory and is cleared by a reload, the end of the session, an import, deleting a
  card/deck or changing the unit; the answer to the last card can also be undone in the Finished state.

### 3.13 Bonus: written test
- For one deck: all cards in random order; only the question is shown and the user types the answer (Enter = submit); then the result
  and the correct answer.
- After trimming leading and trailing spaces, the text must match exactly (as the assignment says). An empty answer counts as wrong.
- **Done when:** at the end the number of correct and wrong answers is shown and, for each mistake, the question, the user's answer and
  the correct answer; the test logic receives only the question/answer of a card (not its box and times), so by its types alone it
  cannot change the schedule; a deck without cards has an empty state.

## 4. Out of scope
- User accounts, cloud sync, any kind of server or API.
- Other spacing algorithms (SM-2, FSRS) or intervals set by the user.
- Images, audio or formatted text in cards; moving a card to another deck.
- Repeating a wrong card within the same session (by the table it goes to box 1 and comes up in a later session).
- Saving an unfinished written test; measuring the "active time" of a session (duration = from the start until the result is recorded).
- PWA and Service Worker.

## 5. Technical constraints
- React + TypeScript (strict), Vite, pnpm, React Router with hash routing (a reload must work on any static host).
- No `any`, no `as`, no `!` and no `@ts-ignore`; unknown data is read only by parse functions that build new objects.
- The domain logic (Leitner, session, cloze, validation, search, written test) is made of pure functions without React and has unit
  tests. One parse path for localStorage and imported files.
- A new dependency needs a written reason in the report.

## 6. Final acceptance test
1. Create a deck and a few cards, edit one, delete one, reload.
2. Test mode + one complete session; check the box and review time of the cards.
3. Timed mode: let the time of one card run out and double-click quickly on another card.
4. Reload in the middle of a session and continue it.
5. Put corrupted data into `localStorage` from the console and reload.
6. Import one valid and one invalid JSON file.
7. Search and filter together; open the app at mobile width.
8. `pnpm typecheck` and `pnpm build` without errors and without `any`.
