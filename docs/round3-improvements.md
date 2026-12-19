# BriefReady: Round 3 Improvements (Status)

Team Beyond Void. Original Round 3 plan updated against the actual codebase as of 19 December 2026.

## Overall status

| Item | Status | Summary |
| --- | --- | --- |
| 30-message Hinglish evaluation set | **Completed** | `eval/hinglish/seed-messages.json` (15 roman, 8 Devanagari, 7 mixed); masking and extraction runs documented in `docs/HINGLISH-EVAL-REPORT.md` |
| Improvement 1: Hinglish chat input | **Completed** (optional toggle omitted) | Masking, Unicode word boundaries, vague words, flags, reply parser, verbatim prompt examples all shipped; `kal`/`parso` intentionally NOT parsed; optional Hinglish question toggle not built |
| Improvement 2: Client answer link | **Partial** | Core `/api/client-link`, `/api/client-answer`, `/answer#<token>`, polling, and auto-merge shipped; **differences from plan below** |
| Improvement 3: Scope history & change requests | **Completed** | Version snapshots, `Mark as agreed`, baseline comparison, offline HTML change-request export, guest + Supabase storage |
| Close partial Round 2 items | **Partial** | Definition of Done and Responsibilities sections exist as extracted lists; no "unassigned" responsibility column; no assumptions auto-included in copied client message; no static style cards |
| Docs & testing | **Completed** | `README.md`, `docs/ARCHITECTURE.md`, `docs/TESTING.md`, `docs/SECURITY.md`; 37 test files / 228 tests passing |

---

## Improvement 1: Hinglish chat input — Completed

- **Prompt changes**: **Completed** (`api/extract.ts`). Verbatim original-script quotes, English field names/categories/labels, and 3 Hinglish/Devanagari/mixed few-shot examples.
- **Masking**: **Completed** (`src/features/dhruv/privacy/`). Hinglish/Devanagari name cues, 1,500-entry `indianNames.json` list, clickable ambiguous-word suggestions, Devanagari digit normalization (`०–९`), and propagation across messages and replies.
- **Word boundaries**: **Completed**. Unicode property escapes (`\p{L}\p{M}\p{N}`) with the `u` flag across masking, vague words, flags, deadlines, and reply parsing.
- **Vague words & flags**: **Completed** (`src/lib/logic/vagueWords.ts`, `src/lib/logic/flags.ts`). Includes Hinglish and Devanagari phrases (`jaldi`, `simple rakhna`, `budget flexible hai`, `wagairah`, `aur bhi`, `unlimited changes`, etc.).
- **Dates**: **Completed (plan corrected)** (`src/lib/logic/deadline.ts`). Concrete dates/durations confirm timelines; relative phrases (`agle hafte`, `is hafte`, `agle mahine`, `X din mein`, `X hafte mein`) offer a suggested date without auto-confirming. **Ambiguous day words `kal` and `parso` are intentionally NOT parsed** and remain clarification questions.
- **Reply parser**: **Completed** (`src/lib/logic/parseReply.ts`). Supports Hinglish/Devanagari confirmations, negatives, `not sure`/`pata nahi`, day-of-month (`15 tak chahiye`), and budget amounts (`55 hazaar`).
- **Optional Hinglish wording toggle for client questions**: **Not built**.
- **Evaluation**: **Completed** (`docs/HINGLISH-EVAL-REPORT.md`). Name masking 2/26 rules-only vs 25/26 with name list and cues (2 over-masked); phone/email 22/22; extraction quotes verified 159/159. Item recall was not measured.

---

## Improvement 2: Client answer link — Partial

- **Implemented**:
  - `POST /api/client-link` (`create`, `extend`, `revoke`, `markMerged`, `status`) with Supabase JWT verification and brief/link ownership checks (`api/client-link.ts`).
  - 32-byte random base64url token, SHA-256 hex `token_hash` stored in `public.client_links`, 24-hour expiry (`api/_clientLink.ts`).
  - Standalone `/answer#<token>` page with no login, URL hash stripped on load, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, `<meta name="robots" content="noindex">`, invalid/expired/revoked/already-answered/error states, and double-submit protection (`src/features/answer/AnswerPage.tsx`).
  - `POST /api/client-answer` (`get`, `submit`) with atomic single-submission update, snapshot validation, 10 KB body cap, 500 code-point `Other` cap, client-side `mask()`, and server-side email/phone regex masking (`api/client-answer.ts`).
  - Owner-only `SELECT` RLS on `public.client_links`; no anonymous DB access (`supabase/client_links.sql`).
  - Active-tab polling (`3s`, backoff to `10s` after 3 failures) and idempotent auto-merge into a new `client-link:<linkId>` scope-history version (`clientLinkPolling.ts`, `clientLinkMerge.ts`, `BriefReadyFlow.tsx`).
  - Created link URL cached in creator tab `sessionStorage` (`briefready:clientLinkUrl:<briefId>`).
  - Guest fallback inside the modal copies formatted questions and opens **Add client reply** (no URL-fragment "link lite" encoder).
- **Differences from original plan (not built / still open)**:
  - **Server copy of answers is NOT deleted after merge**: `markMerged` only sets `merged_at = now()`; `client_links.answers` remains in Postgres.
  - **No WhatsApp share button** in the Client link modal (only Copy link).
  - **No "Client answered" badge on `/dashboard` cards** (status badge appears in the Client link modal inside the review screen, not on the Dashboard).
  - **No "please do not enter personal details" warning** next to the `Other` text input on `/answer`.
  - **No rate limit on `/api/client-answer`** (`api/client-link.ts` has 5/min per IP except `status`; `/api/client-answer` has none).
  - **Freelancer reviews answers before merge**: currently answers auto-merge automatically when the creator tab polls and sees `state === 'submitted'` (manual **Merge answers** button also exists in the `submitted` modal state).

---

## Improvement 3: Scope history and change requests — Completed

- **Implemented**:
  - `BriefVersion` snapshots stored in `public.briefs.versions` (signed-in) and `localStorage` (guest), validated by Zod (`src/types/contracts.ts`, `src/lib/briefs/scopeHistory.ts`).
  - Initial analysis (`v1`), pasted replies (`reply`), and client-link merges (`client_link`) append versions with activity tags (`New`, `Answered`, `Updated`).
  - Version tabs on **Project details**, `Mark as agreed` baseline marker, `Compared with agreed version N` list (`New scope`, `Changed`, `Answered`, `Already covered`) with quotes, and empty state (`No versions recorded yet` / `Nothing to compare yet`).
  - Offline HTML change-request download using `escapeHtml()`. (Minor naming note: uses `buildExportFilename('change-request')`, producing `change-request-todo.html`.)

---

## Partial Round 2 items status

- **Assumptions in copied client message**: **Not built** (`src/features/app/clientMessage.ts` copies numbered questions with lettered options, `Other`, and `Not sure`, without listing assumptions).
- **Responsibilities "unassigned" column**: **Not built** (`DetailsPage.tsx` and `ScreenTwo.tsx` show a flat list of extracted responsibility items).
- **Definition of Done checks**: **Partial** (lists extracted deliverables/features, without interactive completion checkboxes; checkboxes live on the **Project TODO** page).
- **Static style cards**: **Not built / removed** (no style cards component exists in the repo; style uses text options).
