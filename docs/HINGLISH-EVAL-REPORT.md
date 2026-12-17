# Hinglish support: evaluation report

Run on 17 December 2026. Extraction model: `gemini-3.1-flash-lite`, called through the real `api/extract` handler. One run of each script.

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

- 30 synthetic messages in `eval/hinglish/`: 15 romanized Hinglish, 8 Devanagari, 7 mixed (English with Hinglish, or Devanagari with Latin).
- Expected names (26), phones and emails (22), items, vague terms and dates are written beside each message. A script checked that every expected value appears verbatim in its message, so labelling typos cannot show up as false misses.
- Messages 01 to 06 were used while building the feature. Messages 07 to 30 were written afterwards and are meant to be harder.
- Messages are made up for testing and have not been compared with real freelancer chats.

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

## How it was measured

**Masking** (`npm run eval:hinglish:mask`): runs only the in-browser masking engine, no network. Name recall counts how many expected names were hidden. Phone and email recall works the same way. "Over-masked words" counts hidden words that were not in the expected lists. Two modes are compared: rules only, and rules plus the name list and Hinglish name cues.

**Extraction** (`npm run eval:hinglish:extract`): sends each masked message through the real extraction handler and counts how many returned quotes pass the verifier (the quote must exist in the masked text after Unicode normalisation). Needs `GEMINI_API_KEY` and `GEMINI_MODEL` in `.env`, or `EVAL_API_URL`.

## What these numbers do and do not show

- Quote verification at 100% means every quote the model returned really exists in the message, in the original language and script, and nothing was translated or invented. It does not prove the model found every requirement, or put each item in the right category. Item recall was not measured.
- Messages 19 and 20 contain no real requirement. The model still returned 2 and 1 items for them. Their quotes are genuine, but whether those items are shown as Unclear or Missing has not been reviewed yet (see open checks).
- Name masking is rule-based. It will miss names that are not on the starter list and have no cue, and it can hide ordinary words that look like cues. One name was missed and two words were over-masked in this run.
- 26 names and 30 messages is a small sample, so percentages should be read together with the counts.
- Extraction is not deterministic, so another run can differ slightly.

## Reproduce

```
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