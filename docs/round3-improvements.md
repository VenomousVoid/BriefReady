# BriefReady: Round 3 Improvements

Team Beyond Void. These are the three improvements named in the Round 2 submission, with the agreed approach for each. Round 3 is scored against exactly these, so each one ships in a simple, working form before any polish.

## Build order

1. Prep: labelled evaluation set (30 messages)
2. Improvement 1: Hinglish chat input
3. Improvement 3: Scope history and change requests (cheapest, built on existing data)
4. Improvement 2: Client answer link (most moving parts)
5. Close partial items, test main journeys, README, PDF

If time runs short, ship each feature in its simplest form rather than dropping one.

---

## Improvement 1: Hinglish chat input

**User-facing goal:** paste a real mixed Hindi and English chat and get the same checked brief, with names still hidden.

**Decision:** no NER and no extra model. Detection stays in the browser and deterministic, so no text leaves the device for name detection.

### Prompt changes (small part)
- Copy quotes verbatim in the original language and script. Never translate or transliterate, otherwise the quote verifier fails.
- Keep field names and labels in English even when the quote is Hinglish.
- Add 3 to 4 short Hinglish few-shot examples (lowercase, mixed script, spelling variants).

### Code changes (larger part)
- **Masking:** name cues ("mera naam", "... ji", "... se baat karo", "regards"), a small gazetteer of common Indian names, matched case-insensitively. Once a name is found, mask every occurrence, including in later replies. Ambiguous words go to the "likely" tier for the user to decide. Bias toward over-masking: a missed name is the real leak.
- **Word boundaries:** JavaScript `\b` does not treat Devanagari as word characters. Review every regex in masking and vague-word matching, using the `u` flag and Unicode property escapes.
- **Vague words:** add Hinglish entries ("jaldi", "thoda simple", "modern type") mapped to the existing option sets.
- **Dates:** parse only a small fixed set ("kal", "parso", "agle hafte"). Anything else becomes a question.
- **Reply parser:** test with Hinglish replies.
- **Optional:** Hinglish wording toggle for client questions.

### How we prove it
On the 30 labelled messages, report:
- the share of Hinglish quotes that pass the verifier
- masking recall on names (rules only vs rules plus gazetteer and cues)

Test the verbatim-quote behaviour first, because it can quietly break everything else.

---

## Improvement 2: Client answer link

**User-facing goal:** the client opens a link, taps answers with no account, and the brief updates without copy and paste.

### Flow
1. The freelancer (signed in) creates a link from a saved brief. The server generates a long random token and stores a share row: brief ID, owner, neutral question set, status, `expires_at` (now + 24h). Only a **hash** of the token is stored.
2. The freelancer sends the link, with a one-tap WhatsApp share button.
3. The client opens the link. The page loads the questions and shows tappable options plus Other and Not sure.
4. The client submits once. The server saves the answers and marks the share as answered.
5. The freelancer sees a "Client answered" badge on the dashboard. Opening it fetches the answers, merges them through the existing reply path, and creates a **new version** in scope history (New, Answered, Changed labels). The server copy is then deleted.

Login is required for the freelancer, because the answer may arrive a day later when no tab is open.

### Lifecycle controls (enforced on the server, never only in the UI)
- **Expire:** 24 hours by default.
- **Extend:** the freelancer resets the expiry to now + 24h.
- **Revoke:** the freelancer stops the link manually.
- **Single submission:** to change an answer, the freelancer extends or issues a new link.

### Security design
- The client never talks to the database directly. Two Vercel endpoints (for example `/api/share` to load questions and a second to submit answers) use the Supabase service key held on the server, like the Gemini key.
- Supabase tables use row-level security for the owner only, with **no anonymous access**. The anon key is public, so the database must refuse anything except the owner's own rows.
- Every call checks: token hash matches, not revoked, not expired, not already answered, payload under a size cap, every question ID belongs to that share.
- Answers are stored as question IDs and option IDs. Free text exists only for Other, with a length cap, a "please do not enter personal details" note, and phone and email masking in the client's browser.
- Free text is always rendered as plain text, never HTML, and the freelancer reviews answers before they merge.
- Shared questions use neutral wording, with no `[[PERSON_1]]` placeholders.

### Reliability states to handle with clear messages
Invalid link, expired link, revoked link, already answered, double submission, offline.

### Known limits (to state in the docs)
- Anyone holding the link can answer, like a "shared with link" document.
- Free-text answers briefly sit on the server until the freelancer fetches them or the link expires.
- Rate limits are held in memory and reset between server instances.

### Guests and fallback
The full link requires the freelancer to be signed in. Guests, or a Supabase problem, get the "link lite" fallback (built only if time allows): it encodes questions in the URL fragment (never sent to a server), and the client sends back a short reply text that the freelancer pastes into the existing reply parser.

---

## Improvement 3: Scope history and change requests

**User-facing goal:** every reply is kept as a version; the user sees what moved against the agreed scope and exports a change request.

### Design
- Each client reply creates a new version of the **Details page**. The latest is shown by default, and a side navigation lets the user switch versions.
- Store the **data** for each version (items, labels, quotes), not the rendered page. The page renders from the snapshot, which keeps the diff and the export simple.
- Keep the existing Updated and Answered labels inside each version.
- **Agreed marker:** the user marks one version as the agreed baseline.
- **Compare with agreed:** shows New scope, Changed and Already covered for the current version, each with its quote.
- **Export:** a change request, reusing the existing offline HTML download.
- **Storage:** guests keep versions in browser storage, signed-in users in Supabase. Only masked data is saved.
- **Empty state:** with only one version, show a clear "nothing to compare yet" message.

---

## Also before the final submission

- Close the partial items: assumptions in the client message, an "unassigned" responsibility column, Definition of Done checks.
- Test the main journeys, including bad input, empty states and repeated attempts, and keep notes for the testing section.
- README that lets someone else run the project, and a threat-model table (risk, what we did, what remains).
