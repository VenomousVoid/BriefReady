# BriefReady

BriefReady turns a pasted client message into a verified, editable project brief, ranked follow-up questions, a versioned scope history, and an offline HTML TODO checklist. Masking runs in the browser first, only the approved masked preview is sent for extraction, every returned quote is checked against the masked text, and token maps stay on the device.

- Live app: https://briefready-seven-neon.vercel.app/ | Repo: https://github.com/VenomousVoid/BriefReady

## Round 3 improvements

1. **Hinglish chat input**: Supports English, Hinglish, Devanagari, and mixed chats using cues, a 1,500-entry Indian name list, clickable ambiguous-word suggestions, and Devanagari digits (`०–९`). Quotes stay verbatim; `kal`/`parso` stay open questions.
2. **Client answer link**: Signed-in users create a 24h `/answer#<token>` link, extend/revoke it, and poll for submissions. Clients answer without an account via options, `Other` (masked client- and server-side, 500 code points), and `Not sure`; answers auto-merge into a new version.
3. **Scope history & change requests**: Initial analysis, pasted replies, and client-link merges become masked version snapshots on **Project details**. Mark a version **Agreed**, compare `New scope`/`Changed`/`Answered`/`Already covered` with quotes, and export offline HTML.

## Features

| Stage | What works |
| --- | --- |
| Paste & mask (`/`, `/test`) | English/Hinglish samples, 5,000-char cap, language tag, auto-mask + select-to-hide, ambiguous-word clicks, optional amount masking, local reveal chips, `/test` demo |
| Analyze & fallback | `/api/extract` via Gemini JSON schema, 25s server / 30s client timeout, single retry/fallback, Unicode quote verifier, manual fallback |
| Brief review | Confirmed/Unclear/Missing/Assumed labels + quotes, editable `Draft, not a contract` brief, copy with optional quotes, tiered questions (`Must ask`/`Should ask`/`Can assume`), `Other`/`Not sure`, assumption ledger + Undo, **Add client reply**, **Client link**, readiness, flags |
| Project details | Scope history tabs, `Mark as agreed`, baseline diff, offline HTML change-request export, Definition of Done, Responsibilities, original message, `Start over` |
| Project TODO | Unlocks when questions are settled and deadline is confirmed; add/edit/check/reorder/remove tasks; separate Assumed list; offline HTML export (`localStorage` checkboxes) |
| Accounts (`/dashboard`) | Optional Google sign-in (Supabase), masked autosave, local token maps, search/sort/delete, OAuth stash, missing-token-map notice |
| Client answer (`/answer`) | No-account page reading `#token` (stripped on load), 24h expiry, invalid/expired/revoked/already-answered states, double-submit guard |

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser (local only)"]
    UI["React SPA"] --> Mask["mask()/restore() + 1,500 names"] --> Logic["verifyQuotes -> audit -> brief -> scopeHistory"]
    UI --- Store["localStorage / sessionStorage"]
  end
  UI -- "maskedText only" --> Extract["POST /api/extract"] --> Gemini["Google Gemini API"]
  UI -- "JWT + briefId/questions" --> Link["POST /api/client-link"] --> Supa[("Supabase Postgres (RLS) + Auth")]
  Client["Client (/answer#token)"] -- "token + answers" --> Answer["POST /api/client-answer"] --> Supa
  UI -- "OAuth + masked briefs + SELECT links" --> Supa
```

```mermaid
sequenceDiagram
  actor F as Freelancer
  participant App as BriefReady UI
  participant L as /api/client-link
  participant DB as Supabase (RLS)
  participant A as /api/client-answer
  actor C as Client
  F->>App: Create link
  App->>L: POST create with JWT, briefId and ShareQuestion
  L->>DB: Insert client_links with SHA-256 token_hash and 24h expiry
  L-->>App: Return 201 with token, linkId and expiresAt
  F->>C: Share answer link
  C->>A: POST get or submit with token and answers
  A->>DB: Atomic update with masked Other text and submitted_at
  App->>L: Poll status every 3 seconds
  L-->>App: Return submitted status
  App->>DB: Owner SELECT answers and questions using RLS
  App->>App: Merge client answers and create new BriefVersion
  App->>L: POST markMerged with linkId
  L-->>App: Set merged_at
```

## Quick start

1. **Prerequisites**: No `engines` field in `package.json` and no `.nvmrc`; verified on Node `v22.24.0` and npm `10.9.9`. Install the Vercel CLI to run `/api/*` functions locally:
   ```bash
   node -v && npm -v && npm i -g vercel
   ```
2. **Clone and install**:
   ```bash
   git clone https://github.com/VenomousVoid/BriefReady.git && cd BriefReady && npm install
   ```
3. **Environment**: Copy `.env.example` to `.env` (`.env` is gitignored — **never commit it**; `eval:hinglish:extract` reads `.env`, and Vite reads `.env` and `.env.local`):
   ```bash
   cp .env.example .env                    # macOS / Linux / Git Bash
   Copy-Item .env.example .env             # Windows PowerShell
   ```
   | Variable | Where to get it | Scope | Required |
   | --- | --- | --- | --- |
   | `GEMINI_API_KEY` | Google AI Studio API keys | Server-only | Yes (for `/api/extract`) |
   | `GEMINI_MODEL` | Gemini model ID (e.g. `gemini-3.1-flash-lite`) | Server-only | Yes (for `/api/extract`) |
   | `GEMINI_FALLBACK_MODEL` | Second Gemini model ID on same key | Server-only | Optional (retry on 429/503) |
   | `DAILY_REQUEST_CAP` | Integer daily global cap (default `500`) | Server-only | Optional |
   | `VITE_SUPABASE_URL` | Supabase → Project Settings → API → Project URL | Browser | Optional (auth & saved briefs) |
   | `VITE_SUPABASE_ANON_KEY` | Supabase → Project Settings → API → anon public key | Browser | Optional (auth & saved briefs) |
   | `SUPABASE_URL` | Same Project URL as above | Server-only | Yes (for client links) |
   | `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API → service_role key | Server-only | Yes (for client links) |
4. **Supabase setup** *(optional — skip for guest mode; masking, extraction, review, TODO, and HTML export still work without Supabase)*: In Supabase **SQL Editor**, run `supabase/schema.sql` first (`public.briefs` + RLS), then `supabase/client_links.sql` (`public.client_links` + RLS SELECT). Under **Authentication → Providers → Google**, enable Google OAuth. Under **URL Configuration → Redirect URLs**, add `http://localhost:3000/**` and your deployed URL (e.g. `https://<app>.vercel.app/**`).
5. **Run locally**: `npm run dev` starts Vite only on `http://localhost:3000` (`host: 0.0.0.0`) and does **not** serve `/api/*` (use it for UI and `/test` demo only). For full-stack (`/api/extract`, client links, auth), use Vercel CLI:
   ```bash
   npm run dev                             # frontend only: http://localhost:3000 (no /api/*)
   vercel link && vercel env pull && vercel dev   # full-stack + /api/* (default http://localhost:3000)
   ```
   If you filled `.env` locally instead of Vercel dashboard env vars, you can run `vercel dev` directly without `vercel env pull`.
6. **Test**: Run the unit/component suite (fresh run: **37 files, 228 tests passed**, Vitest v3.2.7) and optional Hinglish eval scripts:
   ```bash
   npm test -- --run
   npm run eval:hinglish:mask              # offline 30-message masking benchmark
   npm run eval:hinglish:extract           # live extraction check (needs GEMINI_* in .env)
   ```
7. **Build and preview** (no `preview` script in `package.json`, so call Vite directly; preview serves `dist/` only on default port `4173`, without `/api/*`):
   ```bash
   npm run build && npx vite preview
   ```
8. **Deploy to Vercel**: Import the repo in Vercel, add the env vars from step 3 in **Project Settings → Environment Variables**, and deploy (or redeploy after adding vars). `vercel.json` configures headers and SPA rewrites. With Vercel CLI:
   ```bash
   vercel --prod
   ```
9. **Try it in one minute**: Open `/test` for instant synthetic data (no API key needed), or on `/` click: (1) **Try a sample message** (or **Try a Hinglish sample**), (2) **Analyze**, (3) settle open questions or **Use assumption**, (4) **Open Project details** to inspect scope history, (5) **View TODO** → **Download**.
10. **Troubleshooting**:
    - `/api/*` returns `404` under `npm run dev`: Vite has no serverless runtime — run `vercel dev`.
    - `ERR_MODULE_NOT_FOUND` on Vercel functions: keep `.js` extensions on relative imports inside `api/*.ts` (e.g. `./_clientLink.js`).
    - Malformed `VITE_SUPABASE_URL` breaks tests/startup: `src/lib/supabase/client.ts` calls `createClient()` whenever URL and key are non-empty; leave both blank for guest mode or use a valid `https://<ref>.supabase.co` URL.
    - Gemini `429`/`503` (`MODEL_UNAVAILABLE`): set `GEMINI_FALLBACK_MODEL` to a second available model, or click **Continue manually**.
    - Client link returns `500 MISSING_ENV` or `404 BRIEF_NOT_FOUND`: set `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` server-side and run both SQL files in order.

## Testing & evaluation

37 test files, 228 tests passed (`npm test -- --run`). Hinglish eval (30 synthetic messages, 17 Dec 2026, `gemini-3.1-flash-lite`; see [docs/HINGLISH-EVAL-REPORT.md](docs/HINGLISH-EVAL-REPORT.md)):

| Check | Result |
| --- | --- |
| Name masking (rules only / + name list & cues) | 2/26 (8%), 0 over-masked / 25/26 (96%), 2 over-masked |
| Phone & email masking (both modes) | 22/22 (100%) |
| Extraction quotes passing verifier | 159/159 (100%) — checks verbatim existence, not item recall |

## Security, known limits & roadmap

| Risk | What we did | What remains |
| --- | --- | --- |
| PII sent to AI | Browser masking + preview approval; token map stays local | Rule-based masking can miss unlisted names (1/26 in eval) |
| Link tokens | 256-bit `#fragment` token (stripped on load), SHA-256 hash, `no-referrer`/`no-store` | Anyone holding an active link can submit once |
| Client free text | 500 code-point cap; client `mask()` + server email/phone regex | Server skips names/UPI; `answers` retained after `markMerged` |
| Prompt injection / XSS | Untrusted delimiter, JSON schema, Zod, quote check; `escapeHtml()` on exports | Injection may skew items; downloaded HTML holds restored local PII |
| Limits, headers, deps | `/api/extract` 5/min & 30/day/IP (500/day global); `/api/client-link` 5/min (excl. `status`); 0 prod `npm audit` issues | In-memory limits; no limit on `/api/client-answer`; no CSP header; 3 `vitest` dev advisories |

**Other limits**: Created link URLs live only in creator tab `sessionStorage`; saved briefs on another device show placeholders (`localStorage` token map); blocked browser storage falls back silently to in-memory state.

**Roadmap**: (1) Delete `client_links.answers` on merge + expiry cleanup; (2) distributed rate limiting including `/api/client-answer`; (3) strict `Content-Security-Policy` header; (4) upgrade `vitest` (v5) and fix `indianNames.json` import-attribute warning; (5) dashboard "client answered" indicator + `Other`-field privacy note.

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/TESTING.md](docs/TESTING.md), [docs/SECURITY.md](docs/SECURITY.md).

## Credits

**Team Beyond Void**: Aryan (setup, foundation, frontend, polish), Dhruv (masking), Arun (logic), Kunal (core screens). **AI tools**: ChatGPT & Claude (brainstorming, prompts); Google AI Studio, Antigravity, Codex, Cursor & GitHub Copilot (code); Google Gemini (in-product extraction). Team reviewed generated code. **Licence**: No `LICENSE` file is currently present in this repository.
