# Leitner Box

A single-page app for reviewing flashcards with the **Leitner box** method, built with React and TypeScript.
Every card sits in one of five boxes. A correct answer moves it one box forward, a wrong answer sends it back to box 1,
and the next review time is computed from the new box (1, 2, 4, 8 and 16 days).
There is no server: all data stays in the browser's `localStorage`.

- Full feature list and the "done" criteria of each feature: [`PRD.md`](PRD.md)
- Rules for coding agents in this repository: [`AGENTS.md`](AGENTS.md)
- Report, in Persian (data model, separation of logic and UI, dependencies, working with the agent): [`docs/REPORT.md`](docs/REPORT.md), [PDF](docs/REPORT.pdf)
- Agent mistakes seen and fixed during the project: [`docs/agent-log.md`](docs/agent-log.md)

## Getting started

Requirements: Node.js 20 or later and [pnpm](https://pnpm.io) (built with pnpm 12; the lockfile format works with pnpm 9 and later).

```bash
pnpm install      # install dependencies
pnpm dev          # run locally on http://localhost:5173
pnpm build        # production build in dist/
pnpm preview      # serve that production build
```

| Task | Command |
| --- | --- |
| Type check | `pnpm typecheck` |
| Lint (bans `any`, `as`, `!` and `ts-ignore`) | `pnpm lint` |
| Unit tests (single run, no watch mode) | `pnpm test` |
| All of the above + build (before every commit) | `pnpm check` |

Routes use hash routing and Vite's `base` is relative, so the `dist/` folder works on any static host, or even straight from disk,
and reloading a page never gives a 404.

## Pages

| Page | Route | What it does |
| --- | --- | --- |
| Decks | `#/decks` | Create, rename and delete decks; total cards, due cards and cards per box |
| Flashcards | `#/decks/:deckId` | Add, edit and delete basic and cloze cards; start a review or a written test |
| Study sessions | `#/study` | Resume the unfinished session, start a normal or timed review for any deck, history |
| Session | `#/study/session` | The session itself (the navigation bar is hidden) |
| Result | `#/study/results/:id` | Result of one session |
| Written test | `#/decks/:deckId/quiz` | Type the answers; does not change any card's schedule |
| All cards | `#/cards` | Search, plus filters by review status and deck; the values are kept in the URL |
| Settings | `#/settings` | Test mode (minutes), JSON export and import, backup, delete all data |

### Study session shortcuts

| Key | Action |
| --- | --- |
| Space | Show the answer |
| 1 / 2 | I didn't know it / I knew it |
| Ctrl+Z / Ctrl+Y | Undo / redo (normal review only) |

The shortcuts use `KeyboardEvent.code`, so they also work with a Persian keyboard layout.

### Trying it quickly

- **Test mode:** switch the interval unit to minutes in the settings. The box intervals become 1, 2, 4, 8 and 16 minutes, and the
  next review of every card reviewed before is recomputed immediately.
- **Corrupted data:** run for example `localStorage.setItem('leitner:v1:data', '{bad')` in the browser console and reload.
  The app still starts, shows a repair message and keeps the raw copy in `leitner:v1:backup`.

## Code structure

```
src/
  domain/      pure TypeScript: types, Leitner rules, session, cloze, validation, search, written test (no React)
  storage/     the only code that touches localStorage and JSON: load and repair, save, file import and export
  state/       pure reducer and Context (time and ids arrive in the action)
  hooks/       display clock, card timer, starting a session
  components/  shared UI components
  pages/       the pages (each one a separate chunk with React.lazy)
  styles/      tokens.css (colours, spacing, type), base.css, controls.css
```

Data is stored under three keys: `leitner:v1:data` (decks, cloze notes, cards and the unfinished session, written together so they
are never half saved), `leitner:v1:settings` and `leitner:v1:history`. Everything read back goes through the same parser that
checks an imported file.

## Tests

`pnpm test` runs every `src/**/*.test.ts` file, including the table-driven test of the Leitner rules (`src/domain/leitner.test.ts`),
the repair of each kind of corrupted data, the export/import round trip, the session (duplicate answers, Undo/Redo, timed mode)
and the reducer.
