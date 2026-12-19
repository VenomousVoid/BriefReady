# BriefReady: Round 2 Team Plan

**Team Beyond Void** | Build window: 10 to 13 Dec 2026

We work as a **relay**. Each person finishes **all** their work in one turn, then hands over to the next.

`1. Aryan (setup)` → `2. Dhruv` → `3. Arun` → `4. Kunal` → `5. Aryan (finish)`

| Turn | Who | Hand over by |
|---|---|---|
| 1 | Aryan: foundation | Thu 10 Dec, 9 PM |
| 2 | Dhruv: masking | Fri 11 Dec, 11 AM |
| 3 | Arun: logic | Sat 12 Dec, 12 AM (Fri midnight) |
| 4 | Kunal: core screens | Sat 12 Dec, 2 PM |
| 5 | Aryan: remaining frontend, polish, submit | Sat 12 Dec night, submit Sun 13 |

Confirm the exact submission time with the organisers. If you will miss your handover time, tell the team **early**, not at the deadline.

## 1. The turns

### Turn 1: Aryan (foundation)
- [ ] Repo, collaborators, Vite + React + TypeScript, folders, `.gitignore`
- [ ] `src/types/index.ts` (section 3) and a fixture: cafe request + sample AI response
- [ ] App shell and routing with an empty placeholder for each step
- [ ] `/api/extract`: Gemini prompt, JSON schema output, input length cap, rate limit, no body logging
- [ ] `buildBrief()` template (fixed template, no AI)
- [ ] Deploy to Vercel with `GEMINI_API_KEY`

### Turn 2: Dhruv (masking)
- [ ] Regex for phone, email, UPI
- [x] Suggestions for names, company suffixes, amounts, addresses, private links
- [ ] Token map, `mask()`, `restore()`, with tests
- [ ] Manual select to hide, unhide
- [ ] "What the AI will see" preview screen
- [ ] Plug in: paste → mask → preview → `/api/extract`

### Turn 3: Arun (logic)
- [x] Zod schemas, one retry, manual fallback
- [ ] Quote verifier
- [ ] Audit engine, checklists (website, app, logo, generic), contradiction flags
- [ ] Question ranking and Must / Should / Can assume tiers
- [x] Readiness score, Definition of Done, responsibility data, open-ended scope flags
- [x] Scope-diff logic (New scope / Changed / Already covered, with quotes)
- [ ] Tests for the verifier and audit
- [ ] Plug in: API response → validate → verify → audit

### Turn 4: Kunal (core screens)
- [x] Review screen: original beside Confirmed / Unclear / Missing
- [x] Vague-word options
- [x] Editable and copyable brief
- [x] Questions with Other / Not sure, lettered options, and a copyable message
- [x] Client answer flow, reply parser (approved replies go through masking), assumption ledger
- [x] Style cards
- [ ] Plug in: **core runs end to end on the live link**

### Turn 5: Aryan (remaining frontend and finish)
- [x] Readiness, Definition of Done and responsibility sections
- [x] Scope-diff view
- [x] UI polish, mobile layout, loading and error states, accessibility basics
- [ ] End-to-end testing and bug fixes
- [x] README, architecture notes, AI and library disclosure
- [ ] Sign-in and saved briefs with Supabase, **only if everything else is stable**

**If time runs short, cut:** sign-in first, then scope diff, then style cards. Core is never cut.

## 2. While you wait for your turn

Not coding yet? Do this so your turn goes faster:
- Write your **8 test requests** for the 30-request evaluation set (`eval/`), no real client data. Dhruv and Arun lead it.
- Dhruv: write masking test sentences. Arun: draft checklists. Kunal: sketch screens and vague-word options.
- After Turn 4, everyone gets one outside person to try the app and notes the feedback.
- Write your own contribution note.

## 3. Shared contract (`src/types/index.ts`)

Everyone codes against these. Changes go through Aryan.

```ts
export type TokenType =
  | 'PERSON' | 'PHONE' | 'EMAIL' | 'UPI'
  | 'COMPANY' | 'AMOUNT' | 'ADDRESS' | 'LINK';

export interface MaskSuggestion { start: number; end: number; value: string; type: TokenType; }

export interface MaskResult {
  maskedText: string;
  tokenMap: Record<string, string>; // "[[PHONE_1]]" -> original. Never sent to the server.
  suggestions: MaskSuggestion[];    // offsets in the original text
}

export interface ExtractRequest { maskedText: string; }

export type ProjectType = 'website' | 'app' | 'logo' | 'generic';
export type Category = 'deliverable' | 'feature' | 'constraint' | 'date' | 'responsibility';

export interface ExtractedItem {
  id: string;
  category: Category;
  field: string;   // matches a checklist field id, or "other"
  text: string;
  quote: string;   // exact words from maskedText
  unclear: boolean;
}

export interface ExtractResponse { projectType: ProjectType; items: ExtractedItem[]; }

export type Label = 'Confirmed' | 'Unclear' | 'Missing' | 'Assumed';
export type Source = 'request' | 'client_reply' | 'user' | 'checklist';

export interface AuditItem {
  id: string;
  field: string;
  title: string;
  label: Label;
  value?: string;
  quote?: string;
  source: Source;
}

export type Tier = 'must' | 'should' | 'assume';

export interface Question {
  id: string;
  fieldId: string;
  text: string;
  options: string[]; // UI always adds "Other" and "Not sure"
  tier: Tier;
  assumption?: string;
  answer?: string;
}
```

| Function | Owner |
|---|---|
| `mask(text): MaskResult`, `restore(text, tokenMap): string` | Dhruv |
| `verifyQuotes(response, maskedText)`, `audit(response): AuditItem[]` | Arun |
| `buildQuestions(items): Question[]`, `readiness(items)`, `diffScope(agreed, later)` | Arun |
| `buildBrief(items): string` | Aryan |
| `parseReply(text, questions)` | Kunal |

## 4. Product rules (do not break)

1. **Confirmed needs an exact quote** found in the text. A failed check becomes Unclear.
2. **The model never writes the brief.** A fixed template does.
3. **Only the exact approved masked preview leaves the browser.** Revealing a chip is local-only; the token map is never sent.
4. **Assumed never becomes Confirmed** without a matching client reply.
5. The brief is marked **"Draft, not a contract"**.

## 5. Handover and Git rules

Before you hand over:
- [ ] Your part is plugged into the app and works on the live link
- [ ] Tests pass and the build succeeds
- [ ] Merged into `main` through a pull request
- [ ] Message the next person: what works, what doesn't, what to watch out for

Also:
- Work on your own branch (`feat/<name>-<module>`) and pull `main` before starting.
- Commit small and often **from your own GitHub account**. Judges can check history.
- Never commit API keys or `.env`.
- After your turn, stay available to fix bugs in your part.

## 6. Using Google AI Studio safely

- **Do not push or force push to `main` from AI Studio.** Put only your changes on your branch.
- We deploy on **Vercel** with `api/extract.ts`. Do not let AI Studio create its own server.
- Read the code before committing. Judges can ask anyone to explain it.

Start every AI Studio session with this:

```text
Read docs/TEAM_PLAN.md and src/types/index.ts.
I am <NAME>, doing Turn <NUMBER>. Complete my checklist, one item at a time.
Do not change src/types or other members' code unless I approve it.
Do not create a server or backend. We use a Vercel function in api/.
If you need a new package or a type change, tell me first.
Use React + TypeScript and add tests for pure logic.
```

## 7. Current implementation notes

- Mask, review, brief, questions, and reply work from one responsive workspace. Legacy step URLs return to it; `/test` remains available for demos and is labelled sample data.
- Loading progress follows real pipeline stages. Extraction retries once, then offers Retry or a browser-only manual checklist fallback.
- Confirmed details retain an exact quote. Draft option selections do not confirm anything; “Use assumption” records `Assumed` in the ledger. Only a parsed client reply can confirm an assumption.
- Copied questions number each question and letter every option, including Other and Not sure. Free-form Other replies use `1d: details`; Not sure never confirms an answer.
- Client replies have a masked preview and approval step. The approved masked reply is extracted and compared with original scope through `diffScope()`.
- Definition of Done and responsibility sections show extracted deliverables/features and responsibility items with their quotes. Empty sections state when details were not extracted.
- The address matcher is a suggestion, not a guarantee; review the masked preview before approving it.
- **Round 3 update (19 Dec 2026)**: The notes above reflect the original Round 2 handover snapshot. A 30-message synthetic Hinglish evaluation set now lives in `eval/hinglish/` (results in `docs/HINGLISH-EVAL-REPORT.md`), and optional Google sign-in, masked brief persistence (Supabase), and client answer links are implemented — see `README.md`, `docs/ARCHITECTURE.md`, and `docs/round3-improvements.md`.