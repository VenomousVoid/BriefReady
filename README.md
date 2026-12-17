# BriefReady

BriefReady turns a pasted client request into a verified, editable brief. Review detected and manually selected values before approving the masked text for extraction; the token map stays in the browser.

## Requirements

- Node.js 22 or newer
- npm
- A Google Gemini API key for the extraction endpoint
- Vercel CLI for local API development and deployment

## Setup

```bash
npm install
cp .env.example .env
```

Set `GEMINI_API_KEY` and `GEMINI_MODEL` in `.env`. Optionally set `GEMINI_FALLBACK_MODEL` to a second Gemini model available to the same API key; it is tried once if the primary model returns HTTP 429 or 503. To enable optional Google sign-in and saved briefs, also set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (never `service_role`). Keep `.env` local; it is ignored by Git.

## Local development

Use Vercel's local runtime so both the frontend and `/api/extract` are available:

```bash
npx vercel dev
```

The app is served at the local URL printed by Vercel. `npm run dev` starts Vite only and does not provide the serverless API route.

## Build and tests

```bash
npm run build
npm test
```

## Deploy to Vercel

1. Import the repository into Vercel.
2. Set `GEMINI_API_KEY` and `GEMINI_MODEL` (and optionally `GEMINI_FALLBACK_MODEL`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_ANON_KEY`) in the project's environment variables.
3. Deploy. Vercel builds the Vite app and serves `api/extract.ts` as a serverless function.
4. Verify the app routes load on refresh and confirm the Gemini API key is configured only in Vercel environment variables.

The Vercel rewrite rules serve the client app for `/mask`, `/review`, `/brief`, `/questions`, `/reply`, `/test`, and `/dashboard` without rewriting `/api` requests.

## Architecture and privacy

- **Guest mode by default**: The workspace works completely without signing in. When `VITE_SUPABASE_URL` or `VITE_SUPABASE_ANON_KEY` is omitted, sign-in and save controls stay hidden.
- **Masking before analysis**: Masking and restoration use the helpers under `src/features/dhruv/privacy/`. Detected or manually selected values become tokens; revealing a chip only reveals it locally and does not change the outbound preview.
- **Extraction boundary**: The browser sends only `{ "maskedText": "..." }` to the `/api/extract` Vercel function—never the original request or token map. The function validates the request, enforces a 5,000-character limit and in-memory rate limits (5 requests per minute and 30 per day per IP, plus a global daily cap via `DAILY_REQUEST_CAP`), returns `429` with `Retry-After` when exceeded, and calls Gemini using `@google/genai`. When configured, `GEMINI_FALLBACK_MODEL` is attempted once after an upstream 429 or 503; unavailable-model errors are returned as `503` without an automatic client retry.
- **Masked-only cloud storage (optional Supabase)**: When a signed-in user saves a brief, the browser re-masks free-text edits, `"Other"` answers, and notes with the active token map and writes only masked fields to the `briefs` table (protected by Postgres row-level security so users can only read and modify their own rows). Raw messages, raw replies, and token maps are never sent to Supabase. Anything left unhidden in the preview is saved as written.
- **Browser-local token maps**: Each saved brief's token map is stored only in `localStorage` under `briefready:tokenMap:<userId>:<briefId>`. Deleting a brief from `/dashboard` removes both the database row and its local token map. Signing out prompts whether to keep or remove saved browser token maps. If you open a brief on a browser where the token map is missing, BriefReady displays placeholders with a short notice and seeds new token counters above existing tokens so new replies never collide with existing token numbers.
- **OAuth redirect safety**: Starting Google sign-in stashes the active workspace state in `sessionStorage`, restores it after redirect, and deletes the stash immediately (including if sign-in fails or is cancelled).
- `/test` loads clearly labelled synthetic cafe sample data and does not call the extraction endpoint just to load the demo.

## AI and library disclosure

BriefReady uses Google Gemini through the `api/extract.ts` Vercel function and the `@google/genai` SDK. Only user-approved masked text is sent for extraction. Users can inspect the exact outbound preview; revealing a value chip does not unmask the outbound text.

The application uses React and React DOM for the interface, React Router for routing, `@supabase/supabase-js` for optional Google sign-in and masked brief persistence, Vite and TypeScript for development/builds, Zod for schema validation, and Vitest for tests. Privacy masking, brief generation, quote checking, readiness, reply parsing, and scope comparison use local project code.

## 30-request evaluation set

The 30-request evaluation set has not been assembled or scored yet. The repository currently has a synthetic cafe fixture and focused logic tests, not evaluation results. Before reporting results, the team needs:

1. Thirty synthetic requests spanning website, app, logo, and generic work, including short and complex requests, vague wording, contradictions, open-ended scope, privacy-sensitive text, and later scope changes.
2. Human-reviewed expected project types, extracted items, exact quotes, checklist labels, flags, and expected scope-diff outcomes for each request.
3. Explicit privacy expectations for each sample, including values that should be masked and approved previews that must never include a token map.
4. A repeatable evaluation run and a report of measured quote-verification errors, extraction coverage, flag/scope-diff outcomes, and privacy round-trip results. Do not publish scores until this set is run and reviewed.

## Hinglish support

BriefReady supports client messages and replies in English, romanized Hindi (Hinglish), Devanagari Hindi, or a mix of these scripts:

- **What is supported**: Verbatim quote extraction and Unicode-safe verification (`NFC`, whitespace collapsing, curly quotes, zero-width stripping) in the original script, Hinglish vague-word matching (`jaldi`, `simple rakhna`, `budget flexible hai`), open-ended scope flags (`wagairah`, `aur bhi`, `unlimited changes`), concrete dates (`15 jan tak`, `15 January ko`), relative date suggestions (`agle hafte`, `is hafte`, `agle mahine`, `X din mein`, `X hafte mein`), and common Hinglish client replies (`haan theek hai`, `ha ji`, `nahi`, `option B`, `b wala`, `15 tak chahiye`, `budget 55 hazaar`, `pata nahi`, `baad mein batata hoon`).
- **How masking works**: Masking is rule-based and runs entirely in the browser. It combines Hinglish and Devanagari name cues (such as `mera naam ...`, `... ji`, `... ko call karna`), a lazy-loaded starter Indian name list (`src/features/dhruv/privacy/indianNames.json`), clickable underline suggestions for ambiguous everyday words (`sagar`, `kamal`, `sunny`, `anand`, `ravi`), case-insensitive name/company propagation across the message and later replies, and Devanagari digit (`०–९`) support for phone numbers and IDs. Each hidden chip shows a hover tooltip and short hint explaining why it was masked.
- **Masking limitation**: Masking is rule-based and can miss names—always inspect the **Masked preview** and select or click any missed name to hide it before analyzing.
- **What is NOT supported**: Names in transliterated spelling variants absent from the starter list without surrounding cues, ambiguous day words such as `kal` or `parso` (which intentionally become clarification questions rather than auto-parsed dates), uncommon Hinglish date idioms, and languages other than English, Hindi, and Hinglish.

### Hinglish evaluation scripts

Synthetic evaluation data lives under `eval/hinglish/` (`schema.json` and 6 seed messages in `seed-messages.json`):

```bash
# Offline masking benchmark (no API key needed; compares rules-only vs rules + gazetteer + cues)
npm run eval:hinglish:mask

# Live extraction quote-verification benchmark (requires GEMINI_API_KEY + GEMINI_MODEL or EVAL_API_URL)
npm run eval:hinglish:extract
```

