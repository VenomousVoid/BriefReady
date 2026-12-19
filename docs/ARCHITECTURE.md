# BriefReady Architecture

This document expands on the overview in `README.md`. Every diagram, path, limit, and database column reflects the current repository code.

## Repository structure

| Path | Responsibility |
| --- | --- |
| `api/` | Vercel serverless functions (`extract.ts`, `client-link.ts`, `client-answer.ts`), shared helper (`_clientLink.ts`), and handler unit tests |
| `src/App.tsx` | Router setup: standalone `/answer` page and lazy-loaded freelancer routes (`/`, `/test`, `/dashboard`, fallback redirect to `/`) |
| `src/context/` | `AuthContext.tsx` (Supabase Google OAuth, sign-out token-map prompt) and `BriefContext.tsx` (workspace state, stash restore, reset/start-over handler) |
| `src/features/app/` | Main workspace UI (`ScreenOne`, `ScreenTwo`, `DetailsPage`, `TodoPage`, `ReplyDialog`, `ClientLinkSection`, `SiteHeader`, `ConfirmDialog`, `SignOutDialog`, `Toast`, `Tooltip`, `Icons`) plus helpers (`clientLinkPolling.ts`, `clientLinkMerge.ts`, `clientMessage.ts`, `flowRouting.ts`, `maskedPreviewSegments.ts`) |
| `src/features/answer/` | Standalone no-account client answer page (`AnswerPage.tsx`) |
| `src/features/dashboard/` | Saved briefs list, search, sort, delete, and offline TODO download (`DashboardPage.tsx`) |
| `src/features/dhruv/` | Browser masking engine (`privacy/`), 1,500-entry Indian name gazetteer (`indianNames.json`), Unicode word-boundary helper, and TypeScript adapter (`privacyAdapter.ts`) |
| `src/lib/api.ts` | Client wrapper for `POST /api/extract` with 30s abort timeout and `Retry-After` parsing |
| `src/lib/logic/` | Extraction Zod schema, quote verifier, audit engine, checklists, deadline parsing, vague words, flags, question builder, readiness scoring, reply parser, scope diff, pipeline orchestration, language detection |
| `src/lib/brief/` | Brief template generator (`buildBrief.ts`), TODO/plan builder (`buildPlan.ts`), offline HTML exporter (`exportTodoHtml.ts`), share-question normalizer (`shareQuestions.ts`), client-answer merger (`mergeClientAnswers.ts`) |
| `src/lib/briefs/` | Masked brief save payload (`briefPayload.ts`), Supabase repository (`briefRepository.ts`), scope history versioning (`scopeHistory.ts`), localStorage token-map helper (`tokenMapStorage.ts`), OAuth redirect stash (`authStash.ts`) |
| `src/lib/supabase/` | Browser Supabase client initialization (`client.ts`) |
| `src/fixtures/` | Synthetic cafe request and sample extraction response used for `/test` and tests |
| `src/types/` | Core domain types (`index.ts`) and Zod contracts (`contracts.ts`) |
| `supabase/` | SQL migrations (`schema.sql`, `client_links.sql`) |
| `eval/hinglish/` | 30 synthetic Hinglish/Devanagari/mixed evaluation messages, schema, and runner scripts (`eval-mask.mjs`, `eval-extract.mjs`) |
| `docs/` | Architecture, testing, security, evaluation report, Round 3 status, and original Round 2 team plan |

## Data flow and privacy boundary

```mermaid
flowchart TD
  Raw["User pastes raw message"] --> Mask["Browser: maskText()\n(regex + cues + 1,500-name list + manual hides)"]
  Mask --> Preview["Masked preview\n(local reveal chips do NOT alter outbound text)"]
  Mask --> Map["tokenMap\nstays in browser memory / localStorage"]
  Preview -->|"POST /api/extract { maskedText }"| Extract["Vercel: api/extract.ts\nGemini JSON schema"]
  Extract --> Verify["Browser: verifyQuotes()\n(NFC, whitespace, curly quotes, ZWJ/ZWSP)"]
  Verify --> Audit["audit() -> flags() -> buildQuestions() -> readiness()"]
  Audit --> Brief["buildBrief() fixed template\n(AI never writes the brief)"]
  Audit --> History["scopeHistory: BriefVersion snapshot\n(masked data only)"]
  Brief --> UI["Brief review / Project details / TODO"]
  UI -->|"If signed in (masked payload only)"| Supa[("Supabase public.briefs")]
```

Key boundaries:
- **Browser-only**: raw client messages, raw pasted replies, `mask()`/`restore()`, `tokenMap`, quote verification, audit, brief template generation, scope comparison, TODO generation, and HTML export.
- **Server (`api/`)**: Gemini extraction (`/api/extract`), authenticated client-link lifecycle (`/api/client-link`), and public token-gated answer loading/submission (`/api/client-answer`).
- **Database (Supabase)**: stores masked brief payloads and version histories in `public.briefs`, and hashed link tokens, neutral question snapshots, and submitted client answers in `public.client_links`.

## Module responsibilities

- **Masking** (`src/features/dhruv/privacy/`): Detects phone, email, UPI, company suffixes, addresses, links, optional amounts, and person names using English/Hinglish/Devanagari cues, `indianNames.json` (1,500 entries, lazy-loaded), stop-word lists, ambiguous-word click-to-hide suggestions, Devanagari digit normalization (`०–९`), and case-insensitive propagation across messages and replies.
- **Extraction client & pipeline** (`src/lib/api.ts`, `src/lib/logic/pipeline.ts`): Calls `POST /api/extract` with a 30s timeout and abort support. Reports three real stages: `Reading request`, `Checking quotes`, `Building questions`.
- **Quote verifier** (`src/lib/logic/verifyQuotes.ts`, `src/lib/logic/normalize.ts`): Normalizes Unicode (`NFC`), lowercases, collapses whitespace, strips zero-width characters (`ZWSP`, `ZWNJ`, `ZWJ`, `BOM`), and maps curly quotes/dashes. Quotes shorter than 3 normalized characters or absent from `maskedText` downgrade the item to `unclear: true`.
- **Audit & checklists** (`src/lib/logic/audit.ts`, `src/lib/logic/checklists.ts`, `src/lib/logic/flags.ts`): Evaluates 4 project types (`website`, `app`, `logo`, `generic`), assigns `Confirmed` / `Unclear` / `Missing` / `Assumed`, flags open-ended wording (`etc`, `wagairah`, `aur bhi`, `unlimited changes`) and contradictions (`one page` + `blog`/`login`/`shop`/`booking`, `no login` + `sign in`/`accounts`).
- **Deadlines & vague words** (`src/lib/logic/deadline.ts`, `src/lib/logic/vagueWords.ts`): Recognizes English, Hinglish, and Devanagari vague phrases. Concrete dates/durations confirm timelines; relative phrases (`agle hafte`, `is hafte`, `agle mahine`, `X din mein`, `X hafte mein`) offer a suggested date without auto-confirming; ambiguous words (`kal`, `parso`) intentionally stay open questions.
- **Questions & readiness** (`src/lib/logic/questions.ts`, `src/lib/logic/readiness.ts`): Builds `Must ask` (capped at 5), `Should ask`, and `Can assume` tiers from Missing/Unclear items (always keeping `timeline` open until a concrete date/duration is confirmed). Readiness computes weighted percentage of settled (`Confirmed` or `Assumed`) items (`price=2` weight 10, `time=2` weight 8, `price=1` weight 5, `time=1` weight 3, other weight 1).
- **Brief & reply parsing** (`src/lib/brief/buildBrief.ts`, `src/lib/logic/parseReply.ts`): Generates a fixed `Draft, not a contract` template (with optional quote citations). Parses lettered answers (`1b`, `2a`), `Other` (`1d: details`), `Not sure`, and common Hinglish/Devanagari replies (`haan theek hai`, `ha ji`, `nahi`, `pata nahi`, `15 tak chahiye`, `budget 55 hazaar`).
- **Scope diff & version history** (`src/lib/logic/scopeDiff.ts`, `src/lib/briefs/scopeHistory.ts`): `diffScope()` classifies reply items as `new`, `answered`, `changed`, `deferred`, or `covered`. `scopeHistory.ts` stores validated `BriefVersion` snapshots (`initial`, `reply`, `client_link`) in Supabase (signed-in) or `localStorage` (guest), supports marking one version as `agreed`, and compares any version against the baseline.
- **Client link & answer merge** (`src/features/app/ClientLinkSection.tsx`, `clientLinkPolling.ts`, `clientLinkMerge.ts`, `src/lib/brief/shareQuestions.ts`, `src/lib/brief/mergeClientAnswers.ts`): Normalizes open questions so every question ends with `Other` and `Not sure`, polls `/api/client-link` status while the tab is visible, merges submitted answers in one pass (keeping `Not sure` and non-concrete timelines open), appends an idempotent `client-link:<linkId>` version, saves the brief, and calls `markMerged`.
- **TODO & offline HTML exports** (`src/lib/brief/buildPlan.ts`, `src/lib/brief/exportTodoHtml.ts`, `src/features/app/DetailsPage.tsx`): Generates editable tasks from confirmed items only (separate `Assumed` section). Exports standalone offline HTML with `escapeHtml()` escaping; the TODO file persists checkboxes in `localStorage` under `briefready:offline-todo:<slug>`. Note: `DetailsPage` exports change requests via `buildExportFilename('change-request')`, producing `change-request-todo.html`.

## API endpoints

All endpoints accept `POST` only (otherwise `405 METHOD_NOT_ALLOWED` with `Allow: POST`).

### `POST /api/extract` (`api/extract.ts`)
- **Request**: `{ "maskedText": string }`
- **Limits**: 5,000 Unicode code points (`MAX_INPUT_LENGTH`), at least one letter or digit (`[\p{L}\p{N}]`), 5 req/min per IP, 30 req/day per IP, global daily cap via `DAILY_REQUEST_CAP` (default `500`), 25,000 ms timeout.
- **Model behaviour**: Calls `GEMINI_MODEL` with `responseMimeType: "application/json"`, `responseJsonSchema`, and 3 Hinglish/Devanagari/mixed few-shot examples. On upstream `429`, `503`, `UNAVAILABLE`, `RESOURCE_EXHAUSTED`, or `OVERLOADED`, tries `GEMINI_FALLBACK_MODEL` once (if configured and distinct) or retries `GEMINI_MODEL` once after 1,000 ms.
- **Responses**: `200` `ExtractResponse`; `400` `INVALID_REQUEST` / `EMPTY_INPUT`; `405` `METHOD_NOT_ALLOWED`; `413` `INPUT_TOO_LONG`; `429` `RATE_LIMITED` (with `Retry-After`); `500` `SERVICE_NOT_CONFIGURED`; `502` `MODEL_RESPONSE_INVALID` / `EXTRACTION_FAILED` / `FALLBACK_FAILED`; `503` `MODEL_UNAVAILABLE`; `504` `EXTRACTION_TIMEOUT` / `FALLBACK_FAILED`.

### `POST /api/client-link` (`api/client-link.ts`)
- **Auth**: Requires `Authorization: Bearer <supabase-jwt>`; verified via `supabase.auth.getUser(jwt)`. All actions verify brief/link ownership against `user_id`.
- **Limits**: Body size cap `20 KB` (`20 * 1024` JSON string length); `5 req/min` per IP for `create`, `extend`, `revoke`, `markMerged` (`status` is exempt so polling is not throttled); `create` caps: max 50 questions, max 500 code points per question text, max 20 options per question, max 200 code points per option label.
- **Actions**:
  - `create` (`briefId`, `questions`): generates 32 random bytes base64url token, stores SHA-256 hex `token_hash`, sets `expires_at = now + 24h`. Returns `201 { token, linkId, expiresAt }`.
  - `extend` (`linkId`): rejects revoked/submitted links with `409`; resets `expires_at = now + 24h`. Returns `200 { expiresAt }`.
  - `revoke` (`linkId`): sets `revoked_at = now`. Returns `200 { revoked: true }`.
  - `markMerged` (`linkId`): requires `submitted_at` and no `merged_at`; sets `merged_at = now` (does **not** delete `answers`). Returns `200 { merged: true }`.
  - `status` (`briefId`): returns latest link state (`active` | `expired` | `revoked` | `submitted` | `merged` | `null`), `linkId`, and `expiresAt`.
- **Error codes**: `400` `INVALID_REQUEST` / `INVALID_ACTION`; `401` `UNAUTHORIZED`; `403` `FORBIDDEN`; `404` `BRIEF_NOT_FOUND` / `LINK_NOT_FOUND`; `405` `METHOD_NOT_ALLOWED`; `409` `LINK_REVOKED` / `LINK_SUBMITTED` / `NOT_SUBMITTED` / `ALREADY_MERGED`; `413` `REQUEST_TOO_LARGE`; `429` `RATE_LIMITED` (with `Retry-After`); `500` `MISSING_ENV` / `DB_ERROR` / `UPDATE_FAILED` / `QUERY_FAILED` / `INTERNAL_ERROR`.

### `POST /api/client-answer` (`api/client-answer.ts`)
- **Auth**: Public, token-gated via `token` matched by SHA-256 hash against `client_links.token_hash`.
- **Limits**: Body size cap `10 KB` (`10 * 1024` JSON string length); max 50 answers; `otherText` clamped to 500 Unicode code points; no duplicate `questionId`; every `questionId`, `optionId`, `other`, and `notSure` must match the stored question snapshot. **No rate limit is currently applied.**
- **Actions**:
  - `get` (`token`): returns `200 { questions, expiresAt, alreadySubmitted }`.
  - `submit` (`token`, `answers`): defensively regex-masks emails and phones inside `otherText` (on top of client-side `mask()`), then runs an atomic conditional update (`.is('submitted_at', null).is('revoked_at', null).gt('expires_at', now)`). Returns `200 { submitted: true }`.
- **Error codes**: `400` `INVALID_REQUEST` / `INVALID_ANSWER` / `INVALID_ACTION`; `404` `LINK_NOT_FOUND`; `405` `METHOD_NOT_ALLOWED`; `410` `LINK_REVOKED` / `LINK_EXPIRED` / `ALREADY_ANSWERED`; `413` `REQUEST_TOO_LARGE`; `500` `INTERNAL_ERROR`.

## Supabase schema

Run migrations in order:
1. `supabase/schema.sql` — creates `public.briefs`:
   - Columns: `id` (uuid PK), `user_id` (uuid FK `auth.users`), `title`, `project_type`, `masked_request`, `masked_replies`, `extract_response`, `audit_items`, `questions`, `agreed_items`, `scope_changes`, `versions`, `item_changes`, `draft_answers`, `other_drafts`, `manual_notes`, `manual_fallback`, `mask_amounts`, `todo_tasks`, `dismissed_todo_source_ids`, `created_at`, `updated_at`.
   - Trigger: `briefs_set_updated_at` keeps `updated_at` current (`security invoker`, `set search_path = ''`).
   - RLS: enabled; `authenticated` users can `SELECT`, `INSERT`, `UPDATE`, and `DELETE` only rows where `auth.uid() = user_id`.
2. `supabase/client_links.sql` — creates `public.client_links`:
   - Columns: `id` (uuid PK), `brief_id` (uuid FK `public.briefs` cascade), `user_id` (uuid FK `auth.users` cascade), `token_hash` (text unique), `questions` (jsonb), `expires_at` (timestamptz, `check (expires_at > created_at)`), `revoked_at`, `submitted_at`, `merged_at`, `answers` (jsonb), `created_at`.
   - Indexes: `client_links_token_hash_idx`, `client_links_brief_created_idx`.
   - RLS: enabled; `authenticated` users have `SELECT` only where `auth.uid() = user_id`. No insert/update/delete policies exist; mutations run through server-side service-role API routes.

## How a client reply becomes a version

```mermaid
stateDiagram-v2
  [*] --> v1: Initial analysis (trigger: initial)
  v1 --> v2_reply: Pasted reply merged via ReplyDialog (trigger: reply)
  v1 --> v2_link: Submitted link auto-merged (trigger: client_link)
  v2_reply --> v3: Subsequent reply or link
  v2_link --> v3: Subsequent reply or link
```

- **Polling (`src/features/app/clientLinkPolling.ts`)**: Starts while signed in with a saved `briefId` and visible tab. Calls `POST /api/client-link` (`action: "status"`). Repeats every `3,000 ms` while `active` or after 1–2 transient failures; backs off to `10,000 ms` after 3 consecutive failures. Resumes immediately on tab `visibilitychange` back to `visible`. Stops on terminal states (`expired`, `revoked`, `merged`) or `none`.
- **Auto-merge (`clientLinkMerge.ts`, `BriefReadyFlow.tsx`)**: When polling returns `{ type: "submitted", linkId }`, the app reads `answers` and `questions` from `public.client_links` via Supabase owner RLS `SELECT`, calls `mergeClientAnswers()`, appends version `client-link:<linkId>` (idempotent — duplicate merges skip creation), saves the updated brief to `public.briefs`, sets the merged banner message, and calls `POST /api/client-link` with `action: "markMerged"`.
- **In-flight guard**: `markClientLinkMergePending(briefId, linkId)` writes to `sessionStorage` so `shouldShowDetails()` does not redirect mid-merge; cleared on completion, finish, or `Start over`.
