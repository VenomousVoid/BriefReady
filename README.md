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

Set `GEMINI_API_KEY` and `GEMINI_MODEL` in `.env`. Keep this file local; it is ignored by Git.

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
2. Set `GEMINI_API_KEY` and `GEMINI_MODEL` in the project's environment variables.
3. Deploy. Vercel builds the Vite app and serves `api/extract.ts` as a serverless function.
4. Verify the app routes load on refresh and confirm the API key is configured only in Vercel environment variables.

The Vercel rewrite rules serve the client app for `/mask`, `/review`, `/brief`, `/questions`, `/reply`, and `/test` without rewriting `/api` requests.

## Architecture and privacy

- The single-screen workspace keeps the original request, masking controls, token maps, reply state, and editable brief in browser React state.
- Masking and restoration use the existing helpers under `src/features/dhruv/privacy/`. Detected or selected values become tokens; revealing a chip only reveals it locally and does not change the outbound preview.
- The user approves the exact preview before analysis. The browser sends only `{ "maskedText": "..." }` to the existing `/api/extract` Vercel function. It never sends the original request or token map.
- The Vercel function validates the request, enforces a 5,000-character limit and in-memory rate limits (5 requests per minute and 30 per day per IP, plus a global daily cap via `DAILY_REQUEST_CAP`), returns `429` with `Retry-After` when exceeded, and calls Gemini using `@google/genai`. Because limits are kept in memory, counters reset between serverless instances or cold starts. The browser then validates quotes, creates the checklist and questions, calculates readiness, and builds the brief with local logic. The model does not write the brief.
- Client replies have a separate masked preview and approval step. Approved masked replies go through the same extraction/quote-validation pipeline for scope comparison; the token map stays in React state.
- `/test` loads clearly labelled synthetic cafe sample data and does not call the extraction endpoint just to load the demo.

## AI and library disclosure

BriefReady uses Google Gemini through the existing `api/extract.ts` Vercel function and the `@google/genai` SDK. Only user-approved masked text is sent for extraction. Users can inspect the exact outbound preview; revealing a value chip does not unmask the outbound text.

The application uses React and React DOM for the interface, React Router for routing, Vite and TypeScript for development/builds, Zod for schema validation, and Vitest for tests. Privacy masking, brief generation, quote checking, readiness, reply parsing, and scope comparison use the project’s local code; no additional service or dependency was added for the workspace.

## 30-request evaluation set

The 30-request evaluation set has not been assembled or scored yet. The repository currently has a synthetic cafe fixture and focused logic tests, not evaluation results. Before reporting results, the team needs:

1. Thirty synthetic requests spanning website, app, logo, and generic work, including short and complex requests, vague wording, contradictions, open-ended scope, privacy-sensitive text, and later scope changes.
2. Human-reviewed expected project types, extracted items, exact quotes, checklist labels, flags, and expected scope-diff outcomes for each request.
3. Explicit privacy expectations for each sample, including values that should be masked and approved previews that must never include a token map.
4. A repeatable evaluation run and a report of measured quote-verification errors, extraction coverage, flag/scope-diff outcomes, and privacy round-trip results. Do not publish scores until this set is run and reviewed.
