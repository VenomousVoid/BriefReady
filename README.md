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

The Vercel rewrite rules serve the client app for `/mask`, `/review`, `/brief`, `/questions`, and `/reply` without rewriting `/api` requests.
