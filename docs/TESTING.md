# BriefReady Testing

## Automated test suite

Run the suite with:

```bash
npm test -- --run
```

Fresh run on 19 Dec 2026 (Vitest v3.2.7): **37 test files passed, 228 tests passed**.

| Area | Files | Tests | Test files |
| --- | ---: | ---: | --- |
| Masking & Hinglish | 2 | 29 | `src/features/dhruv/privacy/privacy.test.js` (26), `src/lib/logic/languageDetect.test.ts` (3) |
| Extraction, pipeline & verifier | 6 | 39 | `src/lib/logic/verifyQuotes.test.ts` (18), `src/lib/logic/pipeline.test.ts` (10), `src/lib/logic/integration.test.ts` (5), `src/fixtures/cafe.test.ts` (3), `src/lib/logic/eval.test.ts` (2), `src/lib/api.test.ts` (1) |
| Audit, checklists, flags, deadline, questions, readiness & reply parser | 7 | 58 | `src/lib/logic/flags.test.ts` (16), `src/lib/logic/parseReply.test.ts` (13), `src/lib/logic/checklists.test.ts` (9), `src/lib/logic/deadline.test.ts` (7), `src/lib/logic/audit.test.ts` (5), `src/lib/logic/questions.test.ts` (4), `src/lib/logic/readiness.test.ts` (4) |
| Scope diff & version history | 2 | 6 | `src/lib/logic/scopeDiff.test.ts` (5), `src/lib/briefs/scopeHistory.test.ts` (1) |
| Client link, answers, polling & contracts | 6 | 21 | `src/types/contracts.test.ts` (12), `src/lib/brief/shareQuestions.test.ts` (4), `src/features/app/clientLinkPolling.test.ts` (2), `src/lib/brief/mergeClientAnswers.test.ts` (1), `src/features/app/clientLinkMerge.test.ts` (1), `src/features/answer/AnswerPage.test.tsx` (1) |
| Brief, TODO, exports & saved-brief storage | 7 | 19 | `src/lib/brief/buildPlan.test.ts` (7), `src/lib/brief/exportTodoHtml.test.ts` (4), `src/lib/brief/buildBrief.test.ts` (2), `src/lib/briefs/briefPayload.test.ts` (2), `src/lib/briefs/authStash.test.ts` (2), `src/lib/briefs/tokenMapStorage.test.ts` (1), `src/features/app/DetailsPage.export.test.tsx` (1) |
| Routing & UI flows | 3 | 24 | `src/features/app/BriefReadyFlow.test.tsx` (17), `src/features/app/flowRouting.test.ts` (5), `src/features/app/SiteHeader.test.tsx` (2) |
| Server API handlers | 4 | 32 | `api/extract.test.ts` (18), `api/client-answer.test.ts` (6), `api/_clientLink.test.ts` (5), `api/client-link.test.ts` (3) |
| **Total** | **37** | **228** | |

## How each Round 3 improvement is tested

- **Hinglish chat input**: `privacy.test.js` covers Hinglish/Devanagari name cues, stop words, ambiguous suggestions, Devanagari digits (`०–९`), and propagation across replies. `languageDetect.test.ts`, `flags.test.ts`, `deadline.test.ts`, `parseReply.test.ts`, and `verifyQuotes.test.ts` test Unicode-safe word boundaries, Hinglish vague/open-ended/contradiction rules, relative-date suggestions, non-parsing of `kal`/`parso`, and verbatim quote checks. Offline/live 30-message benchmarks live in `eval/hinglish/`.
- **Client answer link**: `api/_clientLink.test.ts` checks token entropy and SHA-256 hashing. `api/client-link.test.ts` covers rate limiting (including `status` exemption). `api/client-answer.test.ts` tests invalid/expired/revoked/already-answered states, payload validation, and defensive masking. `shareQuestions.test.ts`, `mergeClientAnswers.test.ts`, `clientLinkPolling.test.ts`, `clientLinkMerge.test.ts`, `AnswerPage.test.tsx`, and `contracts.test.ts` cover normalization, single-pass merge, polling backoff, idempotent versioning, and standalone answer rendering.
- **Scope history and change requests**: `scopeDiff.test.ts` tests `new`, `changed`, `covered`, `answered`, and `deferred` items with quote normalization. `scopeHistory.test.ts` tests version validation and comparison. `DetailsPage.export.test.tsx` tests change-request export escaping and output.

## Hinglish evaluation

See [docs/HINGLISH-EVAL-REPORT.md](HINGLISH-EVAL-REPORT.md) for the full 30-message evaluation tables, trap cases, reproduction commands, and known limitations. Run offline masking locally anytime with:

```bash
npm run eval:hinglish:mask
```

Run live extraction quote verification (requires `GEMINI_API_KEY` and `GEMINI_MODEL` in `.env`, or `EVAL_API_URL`):

```bash
npm run eval:hinglish:extract
```

## Manual production checklist

Use this checklist on the live deployment (`https://briefready-seven-neon.vercel.app/`) before submission or after releases:

1. **Guest flow**: Load `/`, click **Try a sample message** and **Try a Hinglish sample**, verify masked preview and local reveal chips, select text to hide manually, run **Analyze**, confirm review screen shows quotes and labels.
2. **Demo route**: Load `/test` and confirm synthetic cafe data loads without calling `/api/extract` and displays the sample-data label.
3. **Pasted reply & scope diff**: Open **Add client reply**, paste a Hinglish or numbered reply (e.g. `1b, 2a` plus a new feature), verify masked reply preview, submit, and confirm **Scope history** adds a new version and compares against **Agreed**.
4. **Client answer link**: Sign in with Google, save a brief, open **Client link**, create a link, open `/answer#<token>` in a private window (confirm URL hash clears), submit answers including `Other` (with a phone/email to verify masking) and `Not sure`, and verify the creator tab auto-merges into a new version.
5. **Link lifecycle**: Verify **Extend 24h**, **Revoke**, expired/invalid/already-answered states, and reloading after closing the tab (unavailable URL message appears).
6. **TODO & exports**: Settle all questions and confirm a deadline, open **Project TODO**, edit/add/reorder/check a task, download offline HTML (verify warning dialog and checkbox persistence), and export a change request from **Project details**.
7. **Dashboard & cross-device**: Check `/dashboard` search, sort, delete, and opening a saved brief on a browser without its local token map (placeholder notice appears). Confirm sign-out prompts about keeping/removing local token maps.
8. **Route refresh & error states**: Refresh `/dashboard` and `/answer`, confirm routes resolve cleanly via `vercel.json` rewrites; confirm empty input, rate limits, and network errors show clear recovery actions (including **Continue manually** fallback).
