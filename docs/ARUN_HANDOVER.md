# Arun Logic Handover

This document describes the BriefReady logic layer for Kunal's reference.

## How to use the pipeline

Call `runPipeline(maskedText)` with the masked request text. It returns:

```typescript
interface PipelineResult {
  extractResponse: ExtractResponse;  // Verified AI response
  auditItems: AuditItem[];          // Labeled checklist + extracted items
  questions: Question[];            // Questions for missing/unclear fields
  readiness: ReadinessResult;       // Score and breakdown
}
```

The pipeline runs: extract → verifyQuotes → audit → buildQuestions → readiness.

## Exported functions

### `findQuote(text, quote): { start, end } | null`
Finds a quote in text using normalization (lowercase, collapse whitespace, map quotes/dashes). Returns offsets in the original text, or null if not found or too short.

**Important:** Offsets point into the MASKED text, not the original raw request.

### `verifyQuotes(response, maskedText): ExtractResponse`
Checks every item's quote against maskedText using `findQuote`. Marks items with invalid quotes or invented tokens as `unclear: true`.

### `verifyQuotesDetailed(response, maskedText): VerifyResult`
Same as `verifyQuotes`, but also returns `failedIds` and `downgradedIds` lists for diagnostics.

### `audit(response): AuditItem[]`
Converts an ExtractResponse into audit items with labels:
- **Confirmed:** Valid quote, not vague, `unclear: false`
- **Unclear:** Marked unclear by verifier, or matches a vague word
- **Missing:** Checklist field not in the response

Also checks for vague words (from `vagueWords.ts`) in the item text and quote.

### `buildQuestions(auditItems): Question[]`
Generates questions for Missing and Unclear items. Uses checklist options where available, plus "Other" and "Not sure" for each question.

Questions are tiered:
- **must:** Missing deliverable-critical fields
- **should:** Missing other checklist fields
- **assume:** Unclear fields with an assumption

### `readiness(auditItems): ReadinessResult`
Scores the brief on a 0-100 scale:
- Confirmed items: +1
- Unclear items: +0.5
- Missing items: 0
- Score = (weighted sum / possible) × 100

Returns the score and category counts.

### `diffScope(agreed, later): ScopeDiffItem[]`
Compares agreed audit items against a later ExtractResponse. Each item in the later response is labeled:
- **new:** Field not in agreed
- **changed:** Field in agreed but normalized value differs
- **covered:** Field in agreed with matching normalized value

## Where option lists come from

- **Vague words:** `vagueWords.ts` exports `VAGUE` (regex patterns for modern, quickly, simple, flexible budget) and `matchVague(text)`.
- **Checklists:** `checklists.ts` exports `CHECKLISTS` with fields for each project type (website, app, logo, generic). Each field has `id`, `title`, `ask`, `options`, `price`, `time`, and optional `assume`.

Style, timeline, and budget option arrays are also exported from `vagueWords.ts`.

## What works

- Quote verification catches missing, hallucinated, or invented-token quotes and downgrades them to Unclear.
- Vague-word detection flags common ambiguous terms.
- Multi-tier question ranking.
- Scope diff for change detection.
- Readiness scoring.

## Known limits

- The verifier proves a quote exists in the masked text, but not that the model interpreted it correctly.
- Checklists are fixed per project type. No dynamic field discovery.
- Vague-word rules are regex-based and limited to the patterns in `vagueWords.ts`.

## What doesn't work yet

TODO(Arun)
