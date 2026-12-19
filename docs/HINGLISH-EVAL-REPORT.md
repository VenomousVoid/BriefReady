# Hinglish support: evaluation report

Run on 17 December 2026. Extraction model: `gemini-3.1-flash-lite`, called through the real `api/extract` handler. One run of each script. Offline masking was re-verified on 19 December 2026 with `npm run eval:hinglish:mask` and matched the exact counts below.

## Summary

| Check | Result |
| --- | --- |
| Name masking, rules only | 2/26 (8%) |
| Name masking, rules + name list + cues | 25/26 (96%) |
| Phone and email masking (both modes) | 22/22 (100%) |
| Words masked that should not have been | 0 with rules only, 2 with name list + cues |
| Extraction quotes that pass the quote verifier | 159/159 (100%) across all 30 messages |
| Same, excluding the 3 messages that match prompt examples (01, 02, 03) | 141/141 (100%) |

## Test set

- 30 synthetic messages in `eval/hinglish/seed-messages.json`: 15 romanized Hinglish, 8 Devanagari, 7 mixed (English with Hinglish, or Devanagari with Latin).
- Expected names (26), phones and emails (22), items, vague terms, and dates are written beside each message.
- Messages 01 to 06 were used while building the feature. Messages 07 to 30 were written afterwards and are meant to be harder.
- Messages are synthetic test cases and have not been compared with real freelancer chats.

Deliberate traps in the set (they exist to measure over-masking and wrong parsing):

| Message | Trap |
| --- | --- |
| 08 | "sunny" and "sagar" used as ordinary words, not names |
| 15 | "pata nahi bhaiya": "nahi" is not a name |
| 20 | "kaise ho bhai": "ho" is not a name; "kal" must not become a date; no requirement at all |
| 28 | WhatsApp export lines with timestamps such as "14/12, 6:42 pm" that are not phone numbers |
| 29 | 4521, 500 and 20% that are not phone numbers |
| 30 | "हेडमास्टर साहब" is a title, not a name; the real name is a long unlisted one |
| 11 | A name unlikely to be on any starter list ("jashanpreet"), found only through the cue "mera naam" |
| 14 | "25 tak" has no month, so it must become a question, not a date |
| 18 | "ek page" and a list of many pages contradict each other |
| 19 | A greeting-style message with no real requirement |

## Failed and over-masked masking cases (re-verified 19 Dec 2026)

| Mode | Result | Case ID | Script | Value | Reason / note |
| --- | --- | --- | --- | --- | --- |
| Rules only | Matched (2/26) | `hinglish-03`, `hinglish-23` | mixed | `Sneha`, `Sharma` | Only 2 of 26 expected names caught without name list or cues |
| Rules + name list + cues | Missed (1/26) | `hinglish-06` | mixed | `Vikram Malhotra` | `"Hello team, Vikram Malhotra here."` — not matched by cues or name list |
| Rules + name list + cues | Over-masked | `hinglish-27` | mixed | `jahan` | `reason: "common name list"` (`"website chahiye jahan class schedule dikhe"`) |
| Rules + name list + cues | Over-masked | `hinglish-30` | devanagari | `श्रीमान` | `reason: "matched cue: जी"` (`"श्रीमान जी, मेरा नाम कृष्णमूर्ति अय्यर है।"`) |

## How it was measured

**Masking** (`npm run eval:hinglish:mask`): runs only the in-browser masking engine, no network. Name recall counts how many expected names were hidden. Phone and email recall works the same way. "Over-masked words" counts hidden words that were not in the expected lists. Two modes are compared: rules only (`enableCues: false, enableGazetteer: false`), and rules plus the 1,500-entry name list and Hinglish name cues (`enableCues: true, enableGazetteer: true`).

**Extraction** (`npm run eval:hinglish:extract`): sends each masked message through the real extraction handler and counts how many returned quotes pass the verifier (the quote must exist in the masked text after Unicode normalisation). Needs `GEMINI_API_KEY` and `GEMINI_MODEL` in `.env`, or `EVAL_API_URL`.

## Known limitations

- Quote verification at 100% proves returned quotes exist verbatim in the message in the original language and script. It does **not** prove the model found every requirement or placed each item in the right category; item recall and classification accuracy were not measured.
- Messages `hinglish-19` and `hinglish-20` contain no real requirement, yet the model returned 2 and 1 items respectively. Their raw item labels (`Unclear` / `Missing` vs `Confirmed`) were not saved in the repo, so whether they are correctly suppressed or flagged remains unreviewed.
- Name masking is rule-based: in the 30-message run it missed 1 name (`Vikram Malhotra` in `hinglish-06`) and over-masked 2 words (`jahan` in `hinglish-27`, `श्रीमान` in `hinglish-30`).
- 26 names, 22 contact values, and 30 synthetic messages is a small sample, so percentages should always be read alongside counts.
- Extraction is non-deterministic, so repeat runs can vary slightly.
- Per-message extraction output (individual item labels/categories) is not stored in the repository; only the summary table below is preserved.

## Reproduce

```bash
npm install
npm run eval:hinglish:mask
npm run eval:hinglish:extract   # needs GEMINI_API_KEY and GEMINI_MODEL in .env
```

<details>
<summary>Raw output of the masking run</summary>

```
Hinglish Masking Evaluation (30 seed messages)

| Mode | Name recall | Phone & email recall | Over-masked words |
| --- | --- | --- | --- |
| Rules only | 2/26 (8%) | 22/22 (100%) | 0 |
| Rules + gazetteer + cues | 25/26 (96%) | 22/22 (100%) | 2 |
```

</details>

<details>
<summary>Raw output of the extraction run</summary>

```
Hinglish Extraction Evaluation via api/extract handler (gemini-3.1-flash-lite) (30 seed messages)

| ID | Script | Returned items | Quotes verified | Share passed |
| --- | --- | --- | --- | --- |
| hinglish-01 | roman | 7 | 7/7 | 100% |
| hinglish-02 | devanagari | 5 | 5/5 | 100% |
| hinglish-03 | mixed | 6 | 6/6 | 100% |
| hinglish-04 | roman | 5 | 5/5 | 100% |
| hinglish-05 | devanagari | 5 | 5/5 | 100% |
| hinglish-06 | mixed | 7 | 7/7 | 100% |
| hinglish-07 | roman | 5 | 5/5 | 100% |
| hinglish-08 | roman | 6 | 6/6 | 100% |
| hinglish-09 | devanagari | 6 | 6/6 | 100% |
| hinglish-10 | mixed | 7 | 7/7 | 100% |
| hinglish-11 | roman | 5 | 5/5 | 100% |
| hinglish-12 | roman | 4 | 4/4 | 100% |
| hinglish-13 | devanagari | 5 | 5/5 | 100% |
| hinglish-14 | roman | 5 | 5/5 | 100% |
| hinglish-15 | roman | 4 | 4/4 | 100% |
| hinglish-16 | roman | 8 | 8/8 | 100% |
| hinglish-17 | mixed | 7 | 7/7 | 100% |
| hinglish-18 | roman | 4 | 4/4 | 100% |
| hinglish-19 | devanagari | 2 | 2/2 | 100% |
| hinglish-20 | roman | 1 | 1/1 | 100% |
| hinglish-21 | roman | 5 | 5/5 | 100% |
| hinglish-22 | devanagari | 6 | 6/6 | 100% |
| hinglish-23 | mixed | 6 | 6/6 | 100% |
| hinglish-24 | roman | 5 | 5/5 | 100% |
| hinglish-25 | mixed | 4 | 4/4 | 100% |
| hinglish-26 | devanagari | 4 | 4/4 | 100% |
| hinglish-27 | mixed | 6 | 6/6 | 100% |
| hinglish-28 | roman | 5 | 5/5 | 100% |
| hinglish-29 | roman | 7 | 7/7 | 100% |
| hinglish-30 | devanagari | 7 | 7/7 | 100% |

Total verified quotes: 159/159 (100.0%)
```

</details>