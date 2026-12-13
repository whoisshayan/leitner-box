# AGENTS.md

Leitner-box flashcard SPA. React + TypeScript + Vite, pnpm, client-side only (LocalStorage).
Product scope and "done" criteria live in `PRD.md` — read it before changing behaviour.

## Commands

| Task | Command |
| --- | --- |
| install | `pnpm install` |
| dev server | `pnpm dev` |
| type check | `pnpm typecheck` |
| lint (bans any / as / `!` / ts-ignore) | `pnpm lint` |
| unit tests (single run, never watch mode) | `pnpm test` |
| production build | `pnpm build` |
| everything, before every commit | `pnpm check` |

`as const` is not caught by the linter — do not write it either (`grep -rn "as const" src` must be empty).

## Layout

- `src/domain/` — pure TypeScript: types, Leitner rules, session, cloze, validation, search, quiz. No React, no `localStorage`.
- `src/storage/` — the only code that touches `localStorage`, parses JSON or builds the export file.
- `src/state/` — reducer + context. The reducer is pure: `now`, new ids and randomness arrive in the action payload.
- `src/components/`, `src/pages/` — UI only. Form drafts, the "answer revealed" flag and the timer deadline stay local to their component.

## Must not

- No `any`, `as`, non-null `!`, `@ts-ignore` / `@ts-expect-error`. Narrow `unknown` with the guards in `src/storage/guards.ts`; never call `JSON.parse` or `Array.isArray` on untrusted data elsewhere.
- No `Date.now()`, `Math.random()` or id generation inside `src/domain` or reducers. Read `Date.now()` in the event handler at the moment the user acts.
- Do not reimplement `isDue`, `normalizeText`, card parsing or Leitner rules — import them from `src/domain`. One parser serves both storage loading and JSON import.
- Do not edit the Leitner table test (`src/domain/leitner.test.ts`) to make code pass. Fix the code.
- Do not store a filtered/searched list in state. Derive it with `useMemo` from the full list.
- Use `Map`/`Set` for lookups keyed by ids or names (ids like `__proto__` must be harmless). Build new objects when parsing; never spread raw parsed data.
- Do not call `localStorage` outside `src/storage/`.
- Do not add a dependency without a one-line reason in `docs/REPORT.md` (no uuid, date libraries, form libraries or CDN fonts).
- Never commit `node_modules/`, `dist/`, `.env.local`; always commit `pnpm-lock.yaml`.
- No commit messages like `update`, `fix`, `final`. One task per commit, imperative mood.

## Recurring agent mistakes

Expected before coding (from the assignment's hints):

1. Silencing `JSON.parse` results with `as SomeType` instead of validating — corrupted storage then crashes the app.
2. Timers or listeners in `useEffect` without cleanup, or counting ticks instead of comparing with a deadline.
3. Answer handlers that do not check "is this still the current card of this session?" — double click or click + timeout records twice.
4. Computing the next review time from the old box instead of the new one.

Observed during this project (with the fix) — appended as they happen, details in `docs/agent-log.md`.

5. **Piping a check into `tail`/`head` hides its exit code.** `pnpm check | tail -3` "passed" while typecheck failed and a
   broken tree was committed. Run checks unpiped (redirect to a file), and verify the *staged* tree, not the working tree.
6. **`as const` slips in (three times, all in tests).** The linter does not catch it. Write a typed declaration instead
   (`const answer: SessionAnswer = { outcome: 'correct', … }`) and grep before committing.
7. **Serializers that do not round-trip.** Rebuilding text or data from a normalized/trimmed form changed how it parsed
   (cloze `[[arr[0] ]]` → `[[arr[0]]]`), and repairs that produced values the next load repaired again (deck name suffix
   past the 60-char limit; history re-sorted differently on every load). Every repair or rewrite needs a test that
   "load → save → load" is stable and reports no issues the second time.
8. **Impure render.** `Date.now()` read during render, then `setState` called synchronously in an effect. Use an external
   store (`useSyncExternalStore`) for the display clock and read `Date.now()` in event handlers.
9. **Double clicks on buttons that swap in place.** "Submit" → "Next" (quiz) and "Answer" → next card's "Reveal" sit
   in the same spot, so the second click of a double click acts on the new button. Ignore `event.detail > 1` and keep
   the reducer's current-card guard.
