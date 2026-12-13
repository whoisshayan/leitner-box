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
