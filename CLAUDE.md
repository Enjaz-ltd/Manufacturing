@AGENTS.md

# موك موديول التصنيع — تعليمات المشروع

اقرأ `WORKLOG.md` من الأعلى قبل أي عمل. المرجع: `docs/project-brief.md`، `docs/roadmap.md`، `docs/spec-*.md`، `docs/prompts-*.md`، والمصدر في `docs/source/`.

## Mandatory Rules (from mock-playbook §5, verbatim)

1. **Component reuse.** Every module uses the shared components in `components/`. If a variation is needed, extend the shared component with props — never duplicate it. No generic UI components inside `app/<module>/`.
2. **Mock data through the API only.** JSON lives in `mock-data/` and is read exclusively through `app/api/` (or the agreed client-side store). Pages fetch data; they never import JSON directly or hard-code arrays in components.
3. **Five-screen pattern per module:** List → Detail → Create/Edit → Activity log / Audit trail → Module KPIs.
4. **Theme and direction safety.** Use semantic color tokens only (`bg-card`, `text-muted-foreground`, ...) — no raw hex values in components. Use logical properties (`ps-`, `pe-`, `start-`, `end-`, `text-start`) instead of `pl-`, `pr-`, `left-`, `right-`.
5. **WORKLOG.md.** Read it from the top before any work. After every task, append an entry at the bottom. Append-only — never edit or delete past entries.
6. **Realistic, connected data.** Real-looking names, organizations, dates, reference numbers, and amounts appropriate to the agreed locale — never `Test1`/`Test2` or lorem ipsum. Entities reference each other by ID (`employeeId`, `caseId`, ...).
7. **Small commits.** One commit per screen or feature, using Conventional Commits: `feat(<module>): ...`, `fix: ...`, `chore: ...`, `docs: ...`.
8. **No invented requirements.** If the spec is silent or contradictory, log it and ask.

## Project notes

- **Arabic only, RTL.** All UI text lives in `lib/i18n/labels.ts`. `<html lang="ar" dir="rtl">` is set server-side.
- **Currency:** USD (organization base currency), numbers exactly as in the walkthrough example. Dates `YYYY-MM-DD`; "today" in the data is 2026-12-15. Latin digits.
- **Calculations live in `lib/engine/`** as pure TypeScript functions (no React), covered by Vitest tests that reproduce the walkthrough numbers. UI never re-implements a formula.
- **State:** `mock-data/*.json` → `app/api/*` (300–600 ms latency) → Zustand store in `lib/store/` (persisted to `localStorage`, "reset data" reloads from the API). All mutations go through store actions, which call the engine and append an audit entry.
- **Permissions:** `lib/permissions.ts` (role × permission). Use `useCan()` / `<Can>`; disallowed actions are shown disabled with a tooltip.
- **Base UI:** shadcn here is the Base UI flavour. Do not pass the shared `Button` into `render` of Base UI primitives; use a raw element with `buttonVariants(...)`.
- Docs and `WORKLOG.md` in Arabic; commit messages in English (Conventional Commits).
- Verify every visible change in the browser (zero console errors), `npm run build` and `npm test` before committing.
