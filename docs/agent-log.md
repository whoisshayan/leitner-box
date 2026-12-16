# Agent work log

This file is the actual record of working with a coding agent on this project: what was asked, where the agent was wrong and how it was fixed.
Recurring mistakes were also added to the "Recurring agent mistakes" section of [`AGENTS.md`](../AGENTS.md).

## How we worked

1. **Documents first, then code.** `PRD.md` and `AGENTS.md` were committed before any line of code. The data types
   (`src/domain/types.ts`) were drafted and the agent only reviewed them.
2. **Design review by several independent agents.** Four separate critics (data model, session and timer, storage, user interface)
   read the draft and each returned a list of problems; the decision on each problem was ours.
3. **Commit only a green tree.** Every commit was made with a script that exports exactly the staged files to a separate folder,
   runs `pnpm check` (typecheck, lint, test, build) there and commits only if it succeeds.
4. **Adversarial review.** After the core (domain + storage) was committed, three reviewers with three different angles (correctness of
   the logic, breaking the parser with corrupted data, following the rules) looked for bugs and wrote a probe test for each claim;
   another agent tried to refute every finding. Only reproduced findings were fixed, and each one got a regression test.
5. **Independent pages in parallel.** Four agents worked on separate files (search, settings and import/export, written test, cloze UI),
   and after each of them a reviewer found and fixed bugs in those files. We wrote the study session page (timer and double-click
   guards) separately and with more care.

## Agent mistakes and their fixes

### 1. A test's exit code hidden behind a pipe
The agent ran `pnpm check | tail -3`; the exit code was that of `tail` (zero), so the scaffold was committed although typecheck had
failed (because of untracked files). **Fix:** a commit script that writes the output to a file, checks the exit code of `pnpm check`
itself, and runs it on the staged tree instead of the working tree.

### 2. `as const` (three times) despite an explicit rule
The linter only catches `as SomeType`, not `as const`. Three times the agent wrote `'normal' as const` and
`{ outcome: 'correct' as const }` in test files. **Fix:** replaced with typed declarations (`const answer: SessionAnswer = …`,
`const lastBox: BoxNumber = 5`) and added `grep -rn "as const" src` to the checklist in AGENTS.md.

### 3. A data model that allowed impossible states
The draft types stored a cloze card without `question`/`answer` and modelled the session with several parallel arrays (cards, answers,
current index). The data model critic showed that the arrays could drift apart. **Fix:** every card has a question and an answer,
regenerated from the cloze text; the session is a list of `{cardId, answer | null}`, and the current card and the statistics are
always derived from it.

### 4. Deleting one blank broke other cards of the same text (found by the adversarial review)
`unwrapBlank` rewrote the remaining blanks from their trimmed answers; for a text like `[[arr[0] ]]` the result was `[[arr[0]]]`,
which parses differently, so another card of the same text lost its box. **Fix:** every blank keeps its own raw text, and if the
unwrapped answer would touch a neighbouring bracket, a space separates them; a regression test was added.

### 5. A repair that was needed again on every load (found by the adversarial review)
`uniqueName` added a " (2)" suffix to a 60-character name; the next load cut the name to 60 characters, it became a duplicate again and
was renamed again, so every load showed "data was repaired" and wrote a new backup. The history was also built by repeated
insert-and-sort, which reversed the order of sessions with the same end time on every load (with two tabs open, each kept rewriting
the other). **Fix:** the length of a generated name is limited, the history is sorted once with a deterministic order, and a test
"repaired data loads without messages the second time" was added.

### 6. Reading `Date.now()` during render
The first version of `useNow` read the time in the component body; the purity rule of the linter caught it. The second version called
`setState` synchronously in an effect, which was caught too. **Fix:** a small clock store with `useSyncExternalStore`, which actions
advance with the same time they put in the action, so a newly created card is immediately counted as due.

### 7. Double click on a button that is swapped in place (found by the reviewer of the test page)
In the written test, "submit answer" and "next question" swap in the same spot; the second click of a double click either skipped the
feedback or submitted the next question empty. The agent that built the page missed this although the same risk was written in
AGENTS.md; the reviewer reproduced it with real mouse events. **Fix:** ignore `event.detail > 1` on both buttons (the same guard as
on the session page).

### 8. Tools and environment
- By default Vitest also ran the reviewers' probe tests, which made the commit check slow and red; `include` was limited to `src/**`.
- The commit script used `git stash`, which pulled files out from under the agents working in parallel; it was changed to export the
  staged tree to a separate folder.
- `backdrop-filter` on the header became the containing block of the mobile bottom bar (`position: fixed`), so the bar stuck to the
  top of the page; it was removed at mobile width.
