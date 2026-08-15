# ComplexityLab — Mission Control

> **Project memory · volatile layer.** Current sprint, tasks, blockers.
> **Read this first each session.** Update it every working session.
> Last updated: **2026-12-24**

---

## 2026-08-15 — Domain consolidation: www.complexitylab.top is now the sole canonical URL

Requested: make the custom domain "the main one" instead of the Vercel default
alias. Vercel's own dashboard primary-domain/redirect setting isn't reachable
from this tooling (no domain-management write tool in the Vercel MCP surface),
so this was done at the app layer instead: `frontend/next.config.ts` now has a
`redirects()` list that permanently (308) redirects the bare apex
(`complexitylab.top`) and every known legacy Vercel alias
(`complexity-lab-eight.vercel.app`,
`complexity-lab-tirths-projects-de842079.vercel.app`,
`complexity-lab-git-main-tirths-projects-de842079.vercel.app`) to
`https://www.complexitylab.top`, path and query string preserved. PR preview
deployment hosts are deliberately excluded — they still need to resolve
independently for review. Verified against a live dev server with spoofed
`Host` headers for all four cases (legacy host → 308, apex → 308, canonical →
200, a preview-style host → 200), plus a new unit test
(`tests/unit/next-config-redirects.test.ts`, 3 tests) guarding the same. Also
updated every doc that described `complexity-lab-eight.vercel.app` as an
independently-live URL (README, CLAUDE.md, ARCHITECTURE.md, TRD.md, HANDOFF.md,
PROJECT_BACKLOG.md) — it now redirects rather than independently serving.

Gates: typecheck/lint/build/test all green, 60 files / 638 tests (was 59/635 before this session's 3 new tests).

---

## Current sprint: Calculator without AI, and timing real code (2026-12-24)

**Branch:** `feature/measured-complexity` (not deployed; awaiting the owner's try-out).
**Gate status:** `typecheck ✅ · lint ✅ · build ✅ · test 76 files / 1,260 tests ✅`

- `/big-o-calculator` answers with a rebuilt local rule engine (`parse.ts`, `estimate.ts`, `cost.ts`), instantly and in the browser. It says "Not sure" when it cannot follow the code. AI is an optional second opinion. Signed-in `/analyzer` now works the same way: rules first, "Get a second opinion" calls `/api/analyze`, and "Use the AI's answer" makes that the result to save. Timing is on the calculator only.
- "Measure it" times pasted JavaScript in a sandboxed iframe + worker (`lib/measure`).
- **Accuracy on unseen programs, first try (time class):** old engine 25/60, new 47/60. Twelve of its 55 confident answers were wrong. Earlier unseen sets: 57/70 and 48/70. All misses but four were then fixed and saved as tests, so these programs no longer measure accuracy. On 15 of the 60, AI got 15 and the rules 13.
- Added after the owner's try-out: union-find (`O(α(n))` per operation), shuffle-until-sorted (`O(n · n!)` average), and method calls on objects of classes in the code. A call inside a loop or `if` test is no longer read as a new function.
- **Overnight round, two new sets of 80 programs (time class):** the rules were tuned on set A only, then set B was scored once without looking at it. **Set B: 45/80 → 52/80 right, "sure but wrong" 21 → 16** (56 sure answers, so about 2 in 7 were wrong). This is the figure to quote. Set A went 54 → 77, but it was tuned on. After scoring, set B's misses were studied and 15 more fixed (67/80); that second figure is not a fair test. 144 of the 160 programs are now in the corpus (426 in total).
- New: divide and conquer with any number of parts (`n^1.58`, `n^2.81`), `n · 2ⁿ` / `n · n!` when results are copied, k-way choices (`9ⁿ`), heap slots, buckets and tallies, radix digits (`n·d`), and extra doubt for programs with 5+ loops or over 30 lines, or when the code does not look like the selected language.
- **Known gaps:** two input sizes sometimes reported as one (`n²` instead of `n·m`), linear sieve, `log log n`, Catalan-type counts (`4ⁿ`), `log² n` tree counting, `2^(n/2)`. Memory answers are weaker than time (66/80 on set B) and "Not sure" covers time only. Also spiral matrix walks (n² instead of n·m), jump search, C++ containers passed by value, `std::lower_bound` on a `std::set`.

---

## Previous sprint: Four search-led content pages (2026-12-24)

**Shipped to `main` 2026-12-24** from `content/complexity-guides`.
**Gate status:** `typecheck ✅ · lint ✅ · build ✅ · test 71 files / 730 tests ✅`

- New pages: `/guides/nested-loops-time-complexity`, `/guides/recursive-function-time-complexity`, `/algorithms/python-sort`, `/algorithms/bfs-and-dfs`. Topics came from Google autocomplete phrases.
- New migration `20261224000000_service_role_only.sql` stops the public anon key from calling `apply_progress_event` and `bump_ai_usage`. Tested on a throwaway PGlite database; **not applied to any real database**.
- **Playground is down in production:** `/api/execute` returns 503 because the daily quota lives in Supabase, whose host does not resolve (`execute.quota_check_failed` in the Vercel logs). It fails closed on purpose, because runs cost money.

---

## Previous sprint: Public pages without Clerk, SEO, performance (2026-12-24)

**Shipped to `main` 2026-12-24** from `perf/public-pages-without-clerk`. **Still untested:** Google sign-in, sign-out and opening the dashboard from a public page after the session token expires.
**Gate status:** `typecheck ✅ · lint ✅ · build ✅ · test 71 files / 718 tests ✅`

**Now:**
- `ClerkProvider` moved from `app/layout.tsx` to `components/layout/auth-provider.tsx`, used by the `(app)`, sign-in, sign-up and sso-callback layouts. Public pages no longer load the Clerk handshake.
- Root `app/loading.tsx` removed: it made static HTML ship content inside a hidden div.
- Consent dialog is server-rendered; `lib/consent.ts` holds the cookie constants and a pre-paint script.
- Public-to-app links use `components/ui/app-link.tsx` (full page load), because Clerk can renew an expired session token only on a document request.
- SEO: `lib/seo.ts`, JSON-LD, `app/opengraph-image.tsx`, `public/llms.txt`, truthful sitemap dates, `/sign-in` and `/sign-up` noindex.
- Lighthouse mobile, local production build, median of 3 (before → after): home score 79→91, LCP 4.2s→3.3s, blocking time 288→74 ms, page weight 822→394 kB; calculator score 91→92, LCP 3.2s→3.2s, weight 835→410 kB.

**Blockers checked 2026-12-24** (another developer handles Supabase and Clerk):
- Supabase host `hhnmxyyrihrpyerdmgdw.supabase.co` does not resolve (NXDOMAIN).
- Live Clerk still uses `pk_test`.
- Vercel marks `GROQ_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and `CLERK_SECRET_KEY` "Needs Attention": rotate and store as Secret.

---

## Previous sprint (2026-08-11): Production-readiness audit — CI, global rate limiting, dependency audit

**Active branch:** `claude/production-readiness-ouphab` (based on `main`).
**Gate status:** `typecheck ✅ · lint ✅ · build ✅ (39 routes) · test 48 files / 505 tests ✅`

**Now:** This session audited the whole repo against production readiness (the docs
below had drifted ~7 weeks out of date — `main` had shipped a full SEO content system,
all 5 Learning Hub coaches, mobile fixes, and a custom domain since the last doc
update, none of it reflected here). Findings + fixes:

- **Confirmed live:** app is served correctly at both `complexity-lab-eight.vercel.app`
  and the new custom domain `www.complexitylab.top` (both return 200).
- **Confirmed live gap:** production Clerk is still the dev instance —
  `www.complexitylab.top/sign-in` serves `clerk.accounts.dev`. Upgrading to a
  production Clerk instance is the top remaining item and requires dashboard access
  this session doesn't have (see Beta Blockers below).
- **Fixed — no CI pipeline:** added `.github/workflows/ci.yml` (typecheck → lint →
  build → test on every push/PR to `main`, no secrets required — the build doesn't
  read env vars at build time).
- **Fixed — rate limiting was in-memory only:** `lib/rate-limit.ts` now supports an
  optional Upstash Redis REST backend (`UPSTASH_REDIS_REST_URL` /
  `UPSTASH_REDIS_REST_TOKEN`), enforced globally across serverless instances when
  configured, with automatic fail-open fallback to the original in-memory limiter on
  any Redis error/timeout/misconfiguration. Zero new npm dependencies (REST `fetch`
  calls, same pattern as the Groq/Judge0 clients). All 5 call sites
  (`/api/analyze`, `/api/chat`, `/api/execute`, `checkActionLimit`) now `await`
  the now-async `rateLimit()`. Unconfigured = identical behavior to before.
- **Fixed — dependency vulnerabilities:** `npm audit fix` took 10 advisories (7 high)
  down to 3 (2 low, 1 moderate, both transitive — `dompurify` via `monaco-editor`,
  `esbuild` via the dev/test toolchain). Notably fixed the `next@16.2.7` advisory
  cluster (SSRF, cache confusion, DoS) by resolving to `16.3.0` within the existing
  `^16.2.7` semver range — no code changes needed.
- **Fixed — `.env.example` gaps:** documented `CHAT_PROVIDER`, `CHAT_MODEL` (read by
  `lib/ai/chat.ts` but previously undocumented) and the new `UPSTASH_REDIS_REST_URL` /
  `UPSTASH_REDIS_REST_TOKEN` pair.
- **Fixed — queued F4 Chat UI polish** (was queued since 2026-06-18, never started):
  `components/chat/chat-shell.tsx` — empty state now uses `.animate-rise`, composer
  wrapped in `.premium-panel`, textarea auto-resizes with content (was fixed
  `rows={3}`) up to a 200px cap, streaming placeholder is now three staggered
  pulsing dots instead of a static `...`. No behavior change; all 15 existing
  `chat-shell.test.tsx` assertions (input id/label, send button, `role="log"`,
  bubble class substring) still pass unmodified.
- **Not fixed (needs your access, not mine):** Clerk production instance upgrade;
  reconfirming whether the 4 Supabase migrations (`init`, `progress`, `executions`,
  `chat`) are applied to `hhnmxyyrihrpyerdmgdw`; reconfirming the Judge0/RapidAPI
  subscription is active (last known state was a 403 — unsubscribed).

**Test count:** 500 → **505** (+5: new `rateLimit()` Redis-path unit tests).
**Route count:** 39 (SEO content pages added since the last doc update — see
`PROJECT_BACKLOG.md` for the full list of what shipped undocumented).

### Shipped (2026-06-24, feature/phase3-product-enhancements) — Phase 1 Judge0 Cost Limiting

- **`countAllExecutionsToday()`** (`lib/db/executions.ts`) — new global submission count (no profile_id filter, admin client). Used for billing-period cap across all users.
- **`JUDGE0_GLOBAL_DAILY_CAP_DEFAULT = 900`** (`lib/limits.ts`) — reference constant (~$0.90 overage cap). Active only when `JUDGE0_GLOBAL_DAILY_CAP` env var is explicitly set.
- **`EXECUTE_DAILY_QUOTA`** now env-configurable via `JUDGE0_USER_DAILY_QUOTA` (default 100).
- **`/api/execute` pipeline** extended with three new pre-rate-limit steps:
  - Config guard: 503 when `JUDGE0_API_KEY` is not set (fail-fast before consuming rate tokens).
  - Emergency disable: `JUDGE0_ENABLED=false` → instant 503, no redeployment needed.
  - Global cap: reads `JUDGE0_GLOBAL_DAILY_CAP` at request time; skips when unset (backward-compatible); fails open on DB error (B6 migration may not be applied); blocks at 503 when cap is reached.
- **Timeout label fix**: `AbortError` from the 12 s timeout now returns `"Execution timed out"` instead of the generic `"Execution service unavailable"`.
- **`.env.example`** — documents `JUDGE0_ENABLED`, `JUDGE0_GLOBAL_DAILY_CAP`, `JUDGE0_USER_DAILY_QUOTA`.
- **NaN guard fix**: both `JUDGE0_USER_DAILY_QUOTA` and `JUDGE0_GLOBAL_DAILY_CAP` now use `Number.isFinite()` check — a non-numeric env value no longer silently bypasses limits.
- **31 new tests** (459 → 490 total with upstream additions): config guard, abort timeout label, emergency disable on/off, global cap skip/under/at/above, DB failure degradation, cap=0 disabled path.

### Shipped (2026-06-23, feature/phase3-product-enhancements)

- **Balanced analyzer samples** — all 7 languages now have 4–5 samples covering O(log n)→O(n)→O(n log n)→O(n²)→O(2ⁿ). Engine test fixed (was hardcoded to index [2], now uses `.find()` by ID).
- **Custom (blank) option** — "✏️ Custom (blank)" added to sample dropdown; clears editor, adapts empty-state hint text.
- **Learning Hub** at `/learning` — card grid with DSA Coach + OOP Coach as active links; Git/CLI/SQL coaches as "coming soon" roadmap cards.
- **DSA Coach** at `/learning/dsa` — Groq chat with specialized DSA system prompt; 6 starter prompts (sliding window, brute-force improvement, DP tutorial, pattern detection, BFS vs DFS, next topic).
- **OOP Coach** at `/learning/oop` — Groq chat with specialized OOP system prompt; 6 starter prompts (encapsulation, composition vs inheritance, class design review, SOLID, polymorphism, common mistakes).
- **`coachType` param** added to `/api/chat` — selects DSA or OOP system prompt when present; fully backwards-compatible (optional field).
- **README rewritten** — now accurately reflects all current features, stack, architecture, and env vars.
- **Security audit** — no leaked secrets found in git history or source; `.env.local` correctly gitignored; `.claude/settings.json` tracked but contains only infra IDs (not keys).

**Next session — start here:**

1. **[USER ACTION]** Fix Judge0 403: subscribe to Judge0 CE API at https://rapidapi.com/judge0-official/api/judge0-ce (Basic free plan, 500 req/day). Copy X-RapidAPI-Key → update `JUDGE0_API_KEY` in Vercel project environment variables. After update, also add `JUDGE0_GLOBAL_DAILY_CAP=900` to activate cost protection.
2. **[USER ACTION]** Apply B7 migration in Supabase SQL editor:
   `ALTER TABLE chat_conversations ADD COLUMN IF NOT EXISTS context_metadata jsonb;`
3. Merge PR (feature/phase3-product-enhancements → main) to deploy everything to production.
4. Optional follow-ups: wire RAG context into coach prompts, add chat history UI, email opt-in scaffold

**F3 API contract (for frontend developer):**
- Endpoint: `POST /api/execute`
- Request: `{ code: string, language: string, stdin?: string }`  
- Response: `{ result: ExecutionResult }` — type in `lib/execute/types.ts`
- Languages: `python | javascript | typescript | java | go | rust | cpp`
- Auth: Clerk session required (401 if signed out)

### Shipped (2026-06-13, beta-prep-audit branch — NOT YET MERGED TO MAIN)

The `beta-prep-audit` branch is 4 commits ahead of `main`. All gates green.
**Must be merged before QA begins on production.**

- **P1 fix — `tierFromNotation()` mis-tiered O(n log n) / O(n²)** (`lib/complexity.ts`)
  — rewritten to mirror `complexityTier()` for every Big-O class; unit test added.
- **P1 fix — Low-contrast text** — `--text-muted` → `#8493ac`, `--text-faint` →
  `#7c8aa3`; both clear WCAG AA on dark surfaces (`app/globals.css`).
- **P1 fix — Analyzer result/error not announced to screen readers** —
  `role="status"` + `aria-live="polite"` + `role="alert"` live regions added to
  `ResultsPanel`; covered by new tests.
- **P1 fix — DB errors exposed internal text to users** — `dbError()` now logs
  raw provider text server-side only; all error-state pages updated to friendly copy.
- **P1 fix — Analyzer route had no `loading.tsx`** — added skeleton mirroring
  the workbench layout.
- **QA doc system:** `testing.md` (hub), `TESTING_READINESS_REPORT.md` (risk +
  blockers), `UX_PRE_BETA_REVIEW.md` (per-page UX audit), `TEST_PLAN.md`
  (manual QA checklist).

### Shipped (2026-06-14, beta-prep-audit branch)

- **P1 gap — No ownership-scoping tests** (`tests/integration/db-ownership.test.ts`)
  — 10 new tests covering SEC-02/03: all `lib/db/analyses` + `lib/db/snippets`
  functions assert `profile_id` filter is always applied; cross-account IDOR
  read/delete simulated via PGRST116; insert payload verified to use resolved
  profile id, not a caller-supplied value. Tests: 153 → **163**.
- **P1 gap — Delete/settings Server Actions untested**
  (`tests/integration/delete-actions.test.ts`, `tests/integration/settings-actions.test.ts`)
  — 22 new tests covering `deleteAnalysisAction`, `deleteAnalysisAndRedirectAction`,
  `deleteSnippetAction`, `updateProfileAction`, `deleteAllDataAction`. Asserts:
  rate-limit guard fires first, empty id rejected, DB failures surfaced, all
  `revalidatePath` calls and redirect confirmed on success. Tests: 163 → **185**.
- **EDG-01 fix + SEC-04 coverage** (`tests/integration/analyze-route.test.ts`)
  — EDG-01: boundary test for exactly 100,000-char payload (uses realistic
  multi-line code to avoid regex scan overhead on a single huge line); SEC-04:
  asserts submitted code content never appears in `console.log` output. Tests:
  185 → **187**.
- **AUTH-04 regression covered** (`tests/components/google-auth-button.test.tsx`)
  — 7 new tests for `GoogleAuthButton`: idle state, loading/disabled during
  SSO flight, `sso()` resolving with `{ error }` (the regression path), throw
  path, error-message priority (`longMessage` → `message` → generic fallback),
  sign-up mode calling `signUp.sso()`. Tests: 187 → **194**.
- **`ConfirmDeleteButton` covered** (`tests/components/confirm-delete-button.test.tsx`)
  — 9 new tests: idle state, arm on click, 3s auto-disarm (fake-timer isolated
  describe + `fireEvent` to avoid user-event timer hang), blur-disarm, pending
  state, toast-on-failure, generic-toast fallback, no-toast-on-success. Tests:
  194 → **203**.
- **`AnalyzerWorkbench` covered** (`tests/components/analyzer-workbench.test.tsx`)
  — 8 new tests: initial sample preload, language-switch preserves buffer, sample
  selection, double-trigger guard (ANL-09), Ctrl/⌘+Enter keyboard shortcut,
  successful analysis result + SaveActions render, HTTP error state, network error
  state. Uses real timers + 2s `waitFor` to clear the 650ms MIN_SCAN_MS floor
  (fake timers deadlock React's scheduler in jsdom). Tests: 203 → **211**.

### Shipped (2026-06-17, feature/next-sprint-v1)

- **H1 — JSX parse error fixed** (`components/analyzer/analyzer-workbench.tsx`) —
  Added missing `</div>` closing the toolbar div (merge artifact from `b477d43`).
- **H3 — ResultsPanel a11y + test alignment** — Added `role="status"` and
  `role="alert"` sr-only live regions to `ResultsPanel` (the P1 a11y fix that was
  missing from the component). Fixed stale text assertions in `results-panel.test.tsx`
  and `analyzer-workbench.test.tsx` to match current component text/layout.
- **Dialog type fix** — `initialFocusRef` widened to `RefObject<HTMLElement | null>`
  for React 19 compatibility (previously failed typecheck).
- **Workbench test assertion hardened** — `analyzer-workbench.test.tsx` now checks
  `MOCK_ANALYSIS.time.notation` ("O(n)") in the done-state tests instead of the static
  "Complexity breakdown" heading; proves analysis data actually reaches the screen.
- **Health check: 32 files / 239 tests green.** All four gates re-verified:
  `typecheck ✅ · lint ✅ · build ✅ (16 routes) · test ✅`.

### Shipped (2026-06-18, feature/next-sprint-v1) — Phase 2 F2: Progress System

- **`lib/progress/levels.ts`** — Pure `xpForLevel` / `levelFromXp` / `progressToNextLevel`
  (no server-only; testable in isolation).
- **`lib/progress/achievements.ts`** — Static `ACHIEVEMENTS` catalog (5 entries).
- **`supabase/migrations/20260616000100_progress.sql`** — `user_progress` + `xp_events`
  tables, `level_from_xp` SQL function, `apply_progress_event` atomic RPC. Mirrors the
  TypeScript formulas exactly.
- **`lib/db/progress.ts`** — Server-only data layer: `getProgress`, `awardProgress`,
  `listXpHistory`, `listUnlockedAchievements`, `getProgressStats`. Degrades gracefully
  (DbResult ok:false) when tables are absent — dashboard never 500s.
- **`lib/progress/evaluate.ts`** — Achievement predicate evaluation (server-only).
- **`lib/progress/award.ts`** — `awardProgressForSave` orchestrator; best-effort,
  never throws, never fails the save.
- **`app/(app)/analyzer/actions.ts`** — `saveAnalysisAction` wires in `awardProgressForSave`
  (best-effort, catch-logged).
- **Dashboard widgets** — `LevelCard`, `StreakCard`, `AchievementGrid`, `ActivityChart`
  (all Server Components, hand-rolled inline SVG, no new deps).
- **`app/(app)/dashboard/page.tsx`** — Fetches progress data in parallel with analyses/
  snippets; renders new widgets (degraded empty state when DB absent).
- **Tests: 36 files / 299 tests.** +60 new tests across 4 files:
  `tests/unit/levels.test.ts` (20), `tests/unit/achievements.test.ts` (17),
  `tests/unit/progress-award.test.ts` (6), `tests/components/progress-widgets.test.tsx` (17).
- **Health check (final): 36 files / 299 tests green.**
  `typecheck ✅ · lint ✅ · build ✅ (16 routes) · test ✅`.
- **Merged upstream UI/typography improvements** (`b527363`) — resolved conflicts in
  `dashboard/page.tsx` and `results-panel.tsx`, fixed auto-merge JSX error in
  `analyzer-workbench.tsx` (extra closing div), installed `framer-motion`, updated
  test assertions to match upstream text changes. Branch pushed to origin.

### Shipped (2026-06-18, feature/next-sprint-v1) — Phase 2 F3: Code Execution Backend

**Ownership note:** Backend built here. Frontend (`/playground/page.tsx`, `components/playground/`) owned by the other developer.

- **`supabase/migrations/20260616000200_executions.sql`** — `code_executions` table with RLS enabled; indexed by `(profile_id, created_at desc)` for quota queries.
- **`lib/execute/types.ts`** — `ExecutionStatus` union + `ExecutionResult` interface (transient API shape, not persisted).
- **`lib/execute/languages.ts`** — `JUDGE0_LANGUAGES` map (7 languages → RapidAPI IDs) + `isExecutable()` guard.
- **`lib/execute/judge0.ts`** — Judge0 HTTP client: `buildJudge0Request` (base64 encode, resource limits), `normalizeResult` (status map, base64 decode, 64 KB truncation), `callJudge0` (POST with `wait=true&base64_encoded=true`, `cache:"no-store"`, AbortSignal).
- **`lib/db/executions.ts`** — Server-only DB layer: `countExecutionsToday` (UTC-midnight window, exact count) + `recordExecution` (metadata only — no code/stdout/stdin).
- **`lib/limits.ts`** — Added `MAX_EXEC_CODE_LENGTH` (20k), `MAX_EXEC_STDIN_LENGTH` (4k), `EXECUTE_RATE_LIMIT` (10/min), `EXECUTE_DAILY_QUOTA` (100).
- **`app/api/execute/route.ts`** — `POST /api/execute` with `maxDuration=15`: auth → 10/min burst limit → 100/day DB quota (graceful degrade on check failure) → validate → AbortController(12s) + Judge0 → record metadata (best-effort) → return result. Privacy: code/stdin/stdout never logged or persisted.
- **`proxy.ts`** — Added `/playground(.*)` to `PROTECTED_ROUTES`.
- **`components/layout/nav.ts`** — Added Playground nav item (Terminal icon, `ready: false`).
- **`.env.example`** — Added `JUDGE0_API_KEY` + `JUDGE0_API_HOST` with server-only warning.
- **Tests: 38 files / 341 tests** (+42 new tests):
  - `tests/unit/judge0-normalize.test.ts` (25): normalizeResult, buildJudge0Request, isExecutable
  - `tests/integration/execute-route.test.ts` (17): auth, validation, rate-limiting, graceful degradation, happy path, error paths, privacy/SEC
- **Health check: 38 files / 341 tests green.** `typecheck ✅ · lint ✅ · test ✅`

**Next (F3):** Frontend developer implements `/playground/page.tsx` + `components/playground/` UI; connects to `POST /api/execute`.

### Shipped (2026-06-18, feature/next-sprint-v1) — Phase 2 F4: AI Chat Backend (Backend)

**Ownership note:** Backend complete. Chat UI (`/chat/page.tsx`, `components/chat/`) is for the frontend developer. **F4 migration must be applied manually before any chat data can persist.**

- **`supabase/migrations/20260616000300_chat.sql`** — `chat_conversations` + `chat_messages` + `ai_usage` tables, `bump_ai_usage` atomic upsert RPC. `context_metadata jsonb` for RAG extensibility. RLS deny-by-default on all three tables. **Must be applied to `hhnmxyyrihrpyerdmgdw` before B7 can close.**
- **`lib/ai/groq-client.ts`** (extended) — Added `groqStream()` async generator, `GroqStreamOptions` with `onUsage` callback; `stream_options.include_usage:true` for real token counts.
- **`lib/ai/chat-provider.ts`** — `ChatProvider` interface + `ChatStreamOpts`; separate from `AnalysisProvider` (ISP).
- **`lib/ai/providers/groq-chat.ts`** — Groq streaming chat; throws on missing key (no fallback for chat).
- **`lib/ai/providers/mock-chat.ts`** — Deterministic test mock; fires `onUsage` callback for coverage.
- **`lib/ai/chat.ts`** — Provider registry; `getChatProvider()`; env-driven (`CHAT_PROVIDER`); defaults to groq-if-key-else-mock.
- **`lib/ai/prompts/chat.ts`** — `chatSystemPrompt()` (tutor persona, anchored analysis context, 2000-char code truncation, untrusted-data instruction); `buildChatMessages()` (history windowing).
- **`lib/db/chat.ts`** — Server-only chat data layer: `createConversation`, `getConversation`, `listMessages`, `appendMessage`, `getUsageToday`, `bumpUsage`. All functions accept explicit `profileId` (resolved once at route entry).
- **`lib/limits.ts`** — Added: `MAX_CHAT_MESSAGE_LENGTH=4000`, `CHAT_HISTORY_LIMIT=12`, `CHAT_RATE_LIMIT={limit:20,windowMs:60000}`, `CHAT_DAILY_QUOTA=50`.
- **`types/index.ts`** — Added `Conversation`, `Message`, `AiUsageToday` interfaces.
- **`lib/db/mappers.ts`** — Added `ConversationRow`, `MessageRow`, `mapConversation`, `mapMessage`.
- **`app/api/chat/route.ts`** — `POST /api/chat` with `maxDuration=30`. Full pipeline: auth → parse/validate → getOrCreateProfile (once) → daily quota gate (graceful degrade) → burst rate-limit → get/create conversation → listMessages + buildChatMessages → appendMessage(user, PRE-STREAM) → `ReadableStream` SSE → `finally`: appendMessage(assistant) + bumpUsage(1 turn). Privacy: message content never in `logEvent`.
- **`proxy.ts`** — `/chat(.*)` added to `PROTECTED_ROUTES`.
- **`components/layout/nav.ts`** — Chat nav item added (MessageSquare icon, `ready: false`).
- **Tests: 41 files / 379 tests** (+38 new tests across 3 files).
- **Health check: 41 files / 379 tests green.** `typecheck ✅ · lint ✅ · build ✅ (17 routes) · test ✅`

### Shipped (2026-06-21, backup-before-refactor) — Bug fixes, F3/F4 UI, RAG, Chat Markdown

- **4 pre-existing test failures fixed (0 regressions remaining):**
  - `results-panel.tsx`: `"Analyzing code..."` → `"Analyzing code…"` (unicode ellipsis)
  - `results-panel.test.tsx`: corrected assertion from inaccessible `aria-hidden` FluxLabel text to actual visible `AnalyzingState` body copy
  - `google-auth-button.tsx`: `"Redirecting to Google..."` → `"Redirecting to Google…"`
  - `save-dialog.tsx`: wrapped `HoloPulseLoader` in `aria-hidden="true"` span; `"Saving..."` → `"Saving…"` — fixes accessible name mismatch caused by `role="status"` contributing animated dots to button label
- **Favicon 404 fixed:** Created `public/brand/icon.svg` (dark bg + green checkmark); wired via `app/layout.tsx` metadata `icons` field
- **F3 Playground UI shipped:** `components/playground/playground-shell.tsx` — Monaco editor, language selector, STDIN toggle, Run button, output panel with terminal icon empty state. Connected to `POST /api/execute`. Nav item `ready: true`. `tests/components/playground-shell.test.tsx` (15 tests).
- **F5 Progress UI shipped:** `app/(app)/progress/page.tsx` + `components/progress/progress-page-client.tsx` — hero, stats cards (Level/XP/Streak), Level card with XP bar, streak calendar grid, achievements section, XP history chart (inline SVG), first-analysis CTA. Nav item `ready: true`. `tests/components/progress-page-client.test.tsx` (11 tests).
- **Chat markdown rendering:** Created `components/chat/chat-markdown.tsx` — zero-dependency inline renderer (bold, italic, inline code, fenced code blocks with lang label, headings, lists, paragraphs). Updated `chat-shell.tsx` to use `ChatMarkdown` for assistant messages, plain text for user messages, `aria-label="Loading response"` `…` placeholder during streaming. `tests/components/chat-markdown.test.tsx` (14 tests).
- **In-process RAG shipped:** `lib/ai/rag/knowledge-base.ts` (15 CS complexity knowledge chunks) + `lib/ai/rag/retriever.ts` (keyword-overlap retrieval with tag/title scoring). Updated `chatSystemPrompt()` to accept `ragContext`. Updated `app/api/chat/route.ts` to call `retrieveContext(trimmedMessage, 3)` before prompt. `tests/unit/rag-retriever.test.ts` (15 tests). No new dependencies.
- **Mobile layout verified** (390 × 844): Dashboard, Playground, Progress all correct.
- **Health check: 45 files / 441 tests green.** `typecheck ✅ · lint ✅ · build ✅ (20 routes) · test ✅`

### Shipped (2026-06-18, feature/next-sprint-v1) — Phase 2 F4: AI Chat Frontend (UI)

**Ownership note:** Chat UI implemented in this session (backend dev). Implements the `/chat` page consuming `POST /api/chat` SSE.

- **`components/layout/nav.ts`** — Chat nav item: `ready: true` (was `false`) — now renders as a live link in the app shell.
- **`app/(app)/chat/page.tsx`** — Server Component wrapper; `metadata.title = "Chat · ComplexityLab"`.
- **`app/(app)/chat/loading.tsx`** — Skeleton loading UI matching chat layout (Card + Skeleton primitives).
- **`components/chat/chat-shell.tsx`** — Full `"use client"` Chat UI: state machine (`messages`, `input`, `streaming`, `conversationId`, `error`); hand-rolled `ReadableStream.getReader()` SSE loop; Enter-to-send / Shift+Enter-for-newline; `role="log" aria-live="polite"` message list; empty state; `role="alert"` on error. 14 tests pass covering all behavior paths.
- **`tests/components/chat-shell.test.tsx`** — 14 new tests: empty state, input updates, Shift+Enter guard, user message visible immediately, input cleared, streaming chunks concat, input re-enabled after stream, API 429/SSE error alerts, empty-assistant-placeholder cleanup, conversationId forwarded on second turn.
- **Health check: 42 files / 393 tests green.** `typecheck ✅ · lint ✅ · build ✅ (19 routes) · test ✅`

**B7 graceful degrade:** Chat conversations do not persist between page loads until `20260616000300_chat.sql` is applied to Supabase. No errors surface to users.

**F4 UI Polish (queued — not yet started):**
Visual restyle of the existing `/chat` page. No rebuild — CSS-first enhancement only.
- Animated fade-up empty state using `.animate-rise` (already in `globals.css`)
- Elevated glassy composer using `.premium-panel` + `shadow-glow-green` focus token
- Auto-resize textarea (replace fixed `rows={3}`)
- Pulsing 3-dot thinking indicator using `animate-pulse` (replaces `…` text during streaming)
- **CRITICAL constraints:** keep `id="chat-input"` + `<label htmlFor="chat-input">`, `aria-label="Send message"`, `role="log"`, `role="alert"`, `[class*='rounded-ds-lg px-3']` bubble class substring (test 10 queries this), and both empty-state text strings in DOM at render time (tests assert synchronously). Do NOT use framer-motion — it is not validated in jsdom test paths (only present in `hero-section-nexus.tsx` which has no tests).

### Shipped (2026-06-24, main) — Cross-page integration + Bug fixes

**Tasks completed (LOOP MODE):**
- **Task 1 — Playground execution polling fallback** (`lib/execute/judge0.ts`): RapidAPI free tier returns `{ token }` instead of a result when `wait=true` is unsupported. Added `isTokenOnly()` detection + `pollSubmission()` (5×1s polls until terminal status). `callJudge0()` now transparently handles both synchronous and async Judge0 responses. Confirmed: no `/api/execute` errors in Vercel runtime logs.
- **Task 2 — Chat backend graceful degrade** (`app/api/chat/route.ts`): `getOrCreateProfile()` or `createConversation()` failure no longer returns 500. Route continues in stateless mode (Groq streams regardless of DB state). Confirmed: chat streams a full Groq response locally. Production runtime log shows the expected `conversation_create_failed` logEvent (handled, non-fatal).
- **Task 3 — Analyzer syntax error UI** (`lib/ai/types.ts`, `lib/ai/providers/groq.ts`, `components/analyzer/results-panel.tsx`): Groq system prompt instructs model to emit `"syntaxError"` field for unparseable code. `parseGroqAnalysis` extracts it. `ResultsPanel` shows a red `role="alert"` banner + card gets red border/bg tint. Browser-verified: Groq detected "invalid function keyword and incomplete code".
- **Task 4 — Chat with AI from Analyzer** (`components/analyzer/analyzer-workbench.tsx`, `lib/chat-handoff.ts`): New "Chat with AI" button on results panel. Sets `sessionStorage` handoff with code block + complexity results context. `ChatShell` consumes on mount. Browser-verified: pre-loaded message appears in chat textarea.
- **Task 5 — Open in Playground from Analyzer** (`lib/playground-handoff.ts`): New "Open in Playground" button. Sets `sessionStorage` handoff. `PlaygroundShell` consumes on mount. Browser-verified: Java binary search code pre-loaded in Playground with correct language set.
- **Task 6 — Send to AI Chat from Playground** (`components/playground/playground-shell.tsx`): "Send to AI Chat" button appears when `runState === "done" && result` (any terminal state — including errors, so users can ask AI about failures). Builds context message with code + execution output. Requires production testing (JUDGE0_API_KEY not in .env.local).
- **Task 7 — Send to Analyzer from Playground** (`lib/analyzer-handoff.ts` reuse): "Analyze" button in Playground toolbar. Sets analyzer handoff and navigates to `/analyzer`. Browser-verified: code appears pre-loaded, language preserved, sample selector shows "Load a sample..." (not a sample).
- **Task 8 — Progress section** — NOT TOUCHED.

**Additional fixes this session:**
- **DB schema fix** (`lib/db/chat.ts`, `lib/db/mappers.ts`, `types/index.ts`): `context_metadata` column absent from live `chat_conversations` table. Removed from INSERT payload; made optional in `ConversationRow` and `Conversation` types. Production `PGRST204` error eliminated.
- **Task 6 gate** widened: "Send to AI Chat" now shows for any finished run (not just `accepted`), so users can ask AI about compile/runtime errors too.

**New tests (18 added, 441 → 459):**
- `tests/unit/chat-handoff.test.ts` (5 tests): round-trip, one-shot clear, null on empty, invalid payload rejection, storage error swallowing
- `tests/unit/playground-handoff.test.ts` (6 tests): same pattern + all 7 language IDs
- `tests/unit/judge0-polling.test.ts` (6 tests): direct response path, token-only → poll → accepted, poll retry on In Queue, missing key, non-2xx, exhausted polls
- `tests/unit/groq-provider.test.ts` (+3 tests): `syntaxError` field set, omitted when absent, truncated to 200 chars

**Playwright verified:** Analyzer analysis, Open in Playground (code pre-load), Analyze from Playground (code handoff), Chat with AI (pre-loaded message), Chat streaming (Groq response), Syntax error red banner.

### Previously shipped (on main, 2026-06-10)
- UX polish sprint P1–P5: analyzer onboarding, landing honesty, mobile,
  toast system, round-trips (open-in-analyzer from analyses + snippets).
- `/analyses/[id]` detail view; product doc system.

## Beta blockers (must clear before public beta)

> ⚠️ **B1/B6/B7/B9 status below is unconfirmed this session** — this sandbox has no
> Supabase/RapidAPI credentials, so these could not be independently re-checked.
> They're carried forward at their last-known status; **please reconfirm in the
> Supabase SQL editor / RapidAPI dashboard** rather than trusting these rows blindly.

| # | Issue | Owner | Status |
|---|---|---|---|
| B1 | **DB migrations unapplied** — `_init.sql`, `_progress.sql`, `_executions.sql` not applied to project `hhnmxyyrihrpyerdmgdw`; saves/dashboard/quota broken. Apply in order. | Ext. developer | 🔵 Last known: external dependency — **please reconfirm** |
| B2 | **Leaked secrets unrotated** | User | ✅ Done (2026-06-18) |
| B3 | **`beta-prep-audit` branch not merged** — 5 code fixes + QA docs + ownership tests | Code | ✅ Presumed resolved — the a11y/`tierFromNotation`/`dbError` fixes are present on `main` today (confirmed via git ancestry: `feature/next-sprint-v1` → `main`, long since merged) |
| B4 | **AUTH-03/04 manual QA** — Google SSO completes + error resets spinner | QA | ⬜ Pending — needs a human with a Google account against production |
| B5 | **SEC-02/03 manual QA** — cross-account ownership (two Google accounts) | QA | ⬜ Pending — needs a human with two Google accounts against production |
| B6 | **F3 migration unapplied** — `supabase/migrations/20260616000200_executions.sql` not applied; quota tracking silently no-ops (graceful degrade, execution still works) | Manual | 🔵 Last known: pending — **please reconfirm** |
| B7 | **F4 migration schema mismatch** — `chat_conversations` table missing `context_metadata` column: `ALTER TABLE chat_conversations ADD COLUMN IF NOT EXISTS context_metadata jsonb;` | Manual | 🔵 Last known: partial — **please reconfirm** |
| B8 | **Judge0 HTTP 403 in production** — RapidAPI account not subscribed to Judge0 CE. Fix: subscribe at https://rapidapi.com/judge0-official/api/judge0-ce (Basic, free 500/day), update `JUDGE0_API_KEY` in Vercel; also add `JUDGE0_GLOBAL_DAILY_CAP=900`. | User | 🔵 Last known: pending — **please reconfirm by running something in `/playground` on production** |
| B9 | **Clerk dev instance live in production** — confirmed this session: `www.complexitylab.top/sign-in` serves `clerk.accounts.dev`, not a production instance. | User | 🔴 Confirmed pending — see "Strongly recommended" below |

## Strongly recommended before public launch

- Provision a **production Clerk instance** (replace `pk_test` / `accounts.dev`) — **B9, confirmed still outstanding**
- ~~Add **CI gate**~~ ✅ **Done (2026-08-11)** — `.github/workflows/ci.yml` runs typecheck + lint + build + test on every push/PR to `main`
- ~~Global rate limiting (Upstash/Vercel KV)~~ ✅ **Done, opt-in (2026-08-11)** — `lib/rate-limit.ts` uses Upstash Redis when `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN` are set in Vercel env vars, else falls back to the original in-memory limiter. **Set those two env vars in Vercel to actually activate cross-instance enforcement** — the code change alone doesn't turn it on.
- `npm audit` — down to 3 low/moderate transitive advisories (dev tooling only); re-run periodically

## Quality gates — last verified 2026-08-11 (claude/production-readiness-ouphab)

| Gate | Result |
|---|---|
| `npm run typecheck` | ✅ 0 errors |
| `npm run lint` | ✅ 0 errors / 0 warnings |
| `npm run build` | ✅ green (39 routes) |
| `npm run test` | ✅ **48 files / 505 tests** |
| `npm audit` | ✅ 3 vulnerabilities (2 low, 1 moderate — transitive, dev tooling), down from 10 (7 high) |
