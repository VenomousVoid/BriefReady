import {
  ACTION_TARGET_CUES,
  AFTER_NAME_CUES,
  AMBIGUOUS_NAMES,
  BEFORE_NAME_CUES,
  COMMON_NON_NAME_WORDS,
  HINGLISH_STOP_WORDS,
  PATTERNS,
} from "./patterns.js";
import {
  escapeRegExp,
  toAsciiDigits,
  WB_END,
  WB_START,
  wordBoundaryRegex,
} from "./wordBoundary.js";

const NON_NAME_SET = new Set(
  COMMON_NON_NAME_WORDS.map((word) => word.normalize("NFC").toLowerCase()),
);
const STOP_WORD_SET = new Set([
  ...NON_NAME_SET,
  ...HINGLISH_STOP_WORDS.map((word) => word.normalize("NFC").toLowerCase()),
  ...AFTER_NAME_CUES.map((word) => word.normalize("NFC").toLowerCase()),
]);
const AMBIGUOUS_NAME_SET = new Set(
  AMBIGUOUS_NAMES.map((word) => word.normalize("NFC").toLowerCase()),
);

const HONORIFIC_RE = /^(?:Mr|Mrs|Ms|Miss|Dr|Prof|Shri|Smt)\.?\s+/iu;
const TOKEN_KEY_RE = /^\[\[([A-Z_]+)_(\d+)\]\]$/;
const WORD_CHAR_END_RE = /[\p{L}\p{M}\p{N}_]$/u;
const WORD_CHAR_START_RE = /^[\p{L}\p{M}\p{N}_]/u;
const CAPITALISED_WORD_RE = /^\p{Lu}\p{Ll}+$/u;
const TITLE_WORD_RE = /^[A-Z][a-z]+$/;
const PLACEHOLDER_OR_WORD_RE = /(\[\[[A-Z_]+_\d+\]\]|\uE000P\d+\uE001)|([\p{L}][\p{L}\p{M}]*)/gu;

export const RESTORE_HISTORY = Symbol.for("briefready.restoreHistory");

let cachedGazetteerSet = null;
let gazetteerPromise = null;

export function isGazetteerLoaded() {
  return cachedGazetteerSet !== null;
}

export async function loadGazetteer() {
  if (cachedGazetteerSet) return cachedGazetteerSet;
  if (!gazetteerPromise) {
    gazetteerPromise = import("./indianNames.json")
      .catch(() => import("./indianNames.json", { with: { type: "json" } }))
      .then((mod) => {
        const list = Array.isArray(mod.default) ? mod.default : mod;
        cachedGazetteerSet = new Set(
          list
            .filter((entry) => typeof entry === "string")
            .map((entry) => entry.normalize("NFC").toLowerCase().trim())
            .filter(
              (entry) =>
                entry && !AMBIGUOUS_NAME_SET.has(entry) && !STOP_WORD_SET.has(entry),
            ),
        );
        return cachedGazetteerSet;
      })
      .catch(() => {
        gazetteerPromise = null;
        return new Set();
      });
  }
  return gazetteerPromise;
}

function escapeCuePhrase(phrase) {
  return phrase
    .trim()
    .split(/\s+/)
    .map((part) => escapeRegExp(part))
    .join("[ \\t]+");
}

const BEFORE_SIGN_OFF_CUE_RE = new RegExp(
  `${WB_START}(?:regards|thanks)${WB_END}(?:[ \\t]*[:,-]?[ \\t]*\\r?\\n[ \\t]*|[ \\t]*[:,-]?[ \\t]*)`,
  "giu",
);

const BEFORE_INLINE_CUE_RE = new RegExp(
  `${WB_START}(?:${BEFORE_NAME_CUES.filter((c) => c !== "regards" && c !== "thanks")
    .map(escapeCuePhrase)
    .join("|")})${WB_END}[ \\t]*[:,-]?[ \\t]*`,
  "giu",
);

const AFTER_OR_ACTION_CUE_RE = new RegExp(
  `${WB_START}(?:${[...ACTION_TARGET_CUES, ...AFTER_NAME_CUES]
    .sort((a, b) => b.length - a.length)
    .map(escapeCuePhrase)
    .join("|")})${WB_END}`,
  "giu",
);

function hasWordBoundaryAround(text, start, end) {
  if (start > 0 && WORD_CHAR_END_RE.test(text.slice(0, start))) {
    return false;
  }
  if (end < text.length && WORD_CHAR_START_RE.test(text.slice(end))) {
    return false;
  }
  return true;
}

function tokenizeWords(text) {
  const tokens = [];
  const regex = new RegExp(PLACEHOLDER_OR_WORD_RE.source, PLACEHOLDER_OR_WORD_RE.flags);
  let match;
  while ((match = regex.exec(text)) !== null) {
    if (match[1]) continue; // Skip [[TOKEN]] and provisional placeholders
    const raw = match[2];
    const start = match.index;
    const end = start + raw.length;
    if (!hasWordBoundaryAround(text, start, end)) continue;
    tokens.push({
      raw,
      lower: raw.normalize("NFC").toLowerCase(),
      start,
      end,
    });
  }
  return tokens;
}

function isStopWord(lower) {
  return STOP_WORD_SET.has(lower);
}

function isCapitalisedMidSentence(text, token) {
  if (!CAPITALISED_WORD_RE.test(token.raw)) return false;
  const before = text.slice(0, token.start);
  const trimmed = before.replace(/[ \t]+$/, "");
  if (trimmed.length === 0) return false;
  // Newline between previous content and token counts as start of line, not mid-sentence
  if (/[\r\n]/.test(before.slice(trimmed.length))) return false;
  if (/[\r\n.!?।…]$/.test(trimmed)) return false;
  return true;
}

function mergeSpans(spans) {
  if (spans.length <= 1) return spans;
  const sorted = [...spans].sort((a, b) => a.start - b.start || b.end - a.end);
  const merged = [{ ...sorted[0] }];
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = merged[merged.length - 1];
    const curr = sorted[i];
    if (curr.start < prev.end) {
      if (curr.end > prev.end) {
        prev.end = curr.end;
      }
      if (!prev.reason && curr.reason) {
        prev.reason = curr.reason;
      }
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

function cleanCueLabel(rawCue) {
  return rawCue.replace(/[\s:,-]+$/g, "").replace(/^[\s:,-]+/g, "").replace(/\s+/g, " ").toLowerCase();
}

function extractCueSpans(text, gazetteerSet) {
  const tokens = tokenizeWords(text);
  if (tokens.length === 0) return [];
  const spans = [];

  function findTokenAt(pos) {
    return tokens.findIndex((token) => token.start === pos);
  }

  function findTokenEndingBefore(pos) {
    for (let i = tokens.length - 1; i >= 0; i -= 1) {
      const token = tokens[i];
      if (token.end < pos && /^[ \t]+$/.test(text.slice(token.end, pos))) {
        return i;
      }
    }
    return -1;
  }

  function captureForward(startIdx, reason) {
    if (startIdx < 0 || startIdx >= tokens.length) return;
    const t1 = tokens[startIdx];
    if (isStopWord(t1.lower)) return;
    let end = t1.end;
    const t2 = tokens[startIdx + 1];
    if (
      t2 &&
      /^[ \t]+$/.test(text.slice(t1.end, t2.start)) &&
      !isStopWord(t2.lower)
    ) {
      end = t2.end;
    }
    spans.push({ start: t1.start, end, reason });
  }

  for (const cueRe of [BEFORE_INLINE_CUE_RE, BEFORE_SIGN_OFF_CUE_RE]) {
    const re = new RegExp(cueRe.source, cueRe.flags);
    let match;
    while ((match = re.exec(text)) !== null) {
      const afterPos = match.index + match[0].length;
      const idx = findTokenAt(afterPos);
      if (idx !== -1) {
        const cueLabel = cleanCueLabel(match[0]);
        captureForward(idx, cueLabel ? `matched cue: ${cueLabel}` : "matched name cue");
      }
    }
  }

  const afterRe = new RegExp(AFTER_OR_ACTION_CUE_RE.source, AFTER_OR_ACTION_CUE_RE.flags);
  let match;
  while ((match = afterRe.exec(text)) !== null) {
    const idx = findTokenEndingBefore(match.index);
    if (idx === -1) continue;
    const tLast = tokens[idx];
    if (isStopWord(tLast.lower)) continue;
    let start = tLast.start;
    let end = tLast.end;
    const tPrev = tokens[idx - 1];
    if (
      tPrev &&
      /^[ \t]+$/.test(text.slice(tPrev.end, tLast.start)) &&
      !isStopWord(tPrev.lower)
    ) {
      start = tPrev.start;
    }
    // If a trailing gazetteer surname immediately follows (unlikely for after-cue, safe check)
    const tNext = tokens[idx + 1];
    if (
      gazetteerSet &&
      tNext &&
      /^[ \t]+$/.test(text.slice(tLast.end, tNext.start)) &&
      gazetteerSet.has(tNext.lower)
    ) {
      end = tNext.end;
    }
    const cueLabel = cleanCueLabel(match[0]);
    spans.push({
      start,
      end,
      reason: cueLabel ? `matched cue: ${cueLabel}` : "matched name cue",
    });
  }

  return mergeSpans(spans);
}

function extractGazetteerSpans(text, gazetteerSet) {
  const tokens = tokenizeWords(text);
  const maskedSpans = [];
  const ambiguous = [];

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (isStopWord(token.lower)) continue;

    const inMain = gazetteerSet ? gazetteerSet.has(token.lower) : false;
    const inAmbiguous = AMBIGUOUS_NAME_SET.has(token.lower);
    if (!inMain && !inAmbiguous) continue;

    const next = tokens[i + 1];
    const hasJoinedNext =
      next &&
      /^[ \t]+$/.test(text.slice(token.end, next.start)) &&
      !isStopWord(next.lower);
    const nextInMain = hasJoinedNext && gazetteerSet ? gazetteerSet.has(next.lower) : false;
    const nextInAmbiguous = hasJoinedNext ? AMBIGUOUS_NAME_SET.has(next.lower) : false;
    const nextIsCapitalisedSurname =
      hasJoinedNext && TITLE_WORD_RE.test(next.raw) && !isStopWord(next.lower);

    if (inMain) {
      if (nextInMain || nextInAmbiguous || nextIsCapitalisedSurname) {
        maskedSpans.push({ start: token.start, end: next.end, reason: "common name list" });
        i += 1;
      } else {
        maskedSpans.push({ start: token.start, end: token.end, reason: "common name list" });
      }
      continue;
    }

    // Ambiguous name: mask if paired with a gazetteer name or capitalised mid-sentence
    if (nextInMain) {
      maskedSpans.push({ start: token.start, end: next.end, reason: "common name list" });
      i += 1;
    } else if (isCapitalisedMidSentence(text, token)) {
      maskedSpans.push({ start: token.start, end: token.end, reason: "capitalised mid-sentence" });
    } else {
      ambiguous.push({
        value: token.raw,
        start: token.start,
        end: token.end,
      });
    }
  }

  return { maskedSpans: mergeSpans(maskedSpans), ambiguous };
}

function stripHonorific(value) {
  return value.trim().replace(HONORIFIC_RE, "").replace(/\s+/g, " ");
}

function getNameWords(value) {
  return stripHonorific(value)
    .split(/\s+/)
    .filter((word) => word.length > 1 && !isStopWord(word.normalize("NFC").toLowerCase()));
}

function getAllNameWordsLower(value) {
  return stripHonorific(value)
    .normalize("NFC")
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word.length > 0);
}

function isBetterCanonicalName(candidate, current) {
  if (!current) return true;
  const candStripped = stripHonorific(candidate);
  const currStripped = stripHonorific(current);
  const candWords = candStripped.split(/\s+/).length;
  const currWords = currStripped.split(/\s+/).length;
  if (candWords !== currWords) return candWords > currWords;

  const candHasHonorific = HONORIFIC_RE.test(candidate.trim());
  const currHasHonorific = HONORIFIC_RE.test(current.trim());
  if (candHasHonorific !== currHasHonorific) return !candHasHonorific;

  const candCap = /^\p{Lu}/u.test(candStripped);
  const currCap = /^\p{Lu}/u.test(currStripped);
  if (candCap !== currCap) return candCap;

  return false;
}

/**
 * maskText("Mail rahul@x.com", { enableOptional: ["AMOUNT"] })
 * returns { maskedText, tokenMap, findings, ambiguousSuggestions }
 *   tokenMap: { "[[EMAIL_1]]": "rahul@x.com" } <- keep this in the browser ONLY
 *   findings: [{ token, type, original, start, end }]
 *   ambiguousSuggestions: [{ value, type, start, end }]
 */
export function maskText(text, options = {}) {
  const enableOptional = options.enableOptional || [];
  const enableCues = options.enableCues !== false;
  const enableGazetteer = options.enableGazetteer !== false;
  const existingTokenMap = options.existingTokenMap || {};
  const existingTokens = options.existingTokens || [];
  const tokenMap = { ...existingTokenMap }; // token -> canonical value
  const tokenReasons = {};                  // token -> UI hint explaining why masked
  const valueToToken = {};                  // "TYPE:value" -> token
  const counters = {};                      // TYPE -> max number so far
  const findings = [];

  for (const token of existingTokens) {
    const match = TOKEN_KEY_RE.exec(token);
    if (!match) continue;
    const type = match[1];
    const num = Number.parseInt(match[2], 10);
    counters[type] = Math.max(counters[type] || 0, num);
  }

  // Seed counters and non-person valueToToken from existingTokenMap
  const existingPersonEntries = [];
  const existingCompanyValues = [];
  const existingCustomValues = [];

  for (const [token, val] of Object.entries(existingTokenMap)) {
    const match = TOKEN_KEY_RE.exec(token);
    if (!match || typeof val !== "string") continue;
    const type = match[1];
    const num = Number.parseInt(match[2], 10);
    counters[type] = Math.max(counters[type] || 0, num);

    const normalizedValue = val.trim();
    if (type === "PERSON") {
      existingPersonEntries.push({ token, value: normalizedValue });
    } else if (type === "CUSTOM") {
      valueToToken[`CUSTOM:${normalizedValue}`] = token;
      existingCustomValues.push(normalizedValue);
    } else {
      valueToToken[`${type}:${normalizedValue.toLowerCase()}`] = token;
      if (type === "COMPANY") {
        existingCompanyValues.push(normalizedValue);
      }
    }
  }

  let indexMap = Array.from({ length: text.length }, (_, index) => index);

  function getNonPersonToken(type, value, start, end, reason) {
    const normalizedValue = value.trim();
    const key =
      type +
      ":" +
      (type === "CUSTOM" ? normalizedValue : normalizedValue.toLowerCase());
    let token = valueToToken[key];
    if (!token) {
      counters[type] = (counters[type] || 0) + 1;
      token = `[[${type}_${counters[type]}]]`;
      valueToToken[key] = token;
      tokenMap[token] = normalizedValue;
      if (reason) {
        tokenReasons[token] = reason;
      }
    } else if (!tokenReasons[token] && reason) {
      tokenReasons[token] = reason;
    }
    findings.push({ token, type, original: normalizedValue, start, end, reason });
    return token;
  }

  let masked = text;
  const allCustomValues = [...new Set([...(options.customValues || []), ...existingCustomValues])]
    .filter((value) => value.trim());
  const customPatterns = allCustomValues.map((value) => ({
    type: "CUSTOM",
    reason: "manually hidden",
    regex: new RegExp(escapeRegExp(value), "gu"),
  }));

  // Track provisional PERSON placeholders so we can merge name parts unambiguously
  const personMatches = []; // { placeholder, original, start, end, reason }
  let personMatchCounter = 0;

  function applyPersonSpans(spans) {
    if (spans.length === 0) return;
    let updated = "";
    const updatedIndexMap = [];
    let copiedThrough = 0;

    for (const span of spans) {
      if (span.start < copiedThrough || span.end <= span.start) continue;
      updated += masked.slice(copiedThrough, span.start);
      for (let i = copiedThrough; i < span.start; i += 1) {
        updatedIndexMap.push(indexMap[i]);
      }

      const value = masked.slice(span.start, span.end);
      const originalStart = indexMap[span.start];
      const originalEnd = indexMap[span.end - 1] + 1;
      const placeholder = `\uE000P${personMatchCounter++}\uE001`;
      personMatches.push({
        placeholder,
        original: value.trim(),
        start: originalStart,
        end: originalEnd,
        reason: span.reason || "matched name",
      });
      updated += placeholder;
      for (let i = 0; i < placeholder.length; i += 1) {
        updatedIndexMap.push(originalStart);
      }
      copiedThrough = span.end;
    }

    if (copiedThrough > 0) {
      updated += masked.slice(copiedThrough);
      for (let i = copiedThrough; i < masked.length; i += 1) {
        updatedIndexMap.push(indexMap[i]);
      }
      masked = updated;
      indexMap = updatedIndexMap;
    }
  }

  function resolveRuleReason(rule, match, valueOffset) {
    if (rule.reason) return rule.reason;
    if (rule.reasonFromGroupPrefix && valueOffset > 0) {
      const cuePrefix = cleanCueLabel(match[0].slice(0, valueOffset));
      if (cuePrefix) return `matched cue: ${cuePrefix}`;
    }
    return undefined;
  }

  function applyRule(rule) {
    const searchTarget = rule.normalizeDigits ? toAsciiDigits(masked) : masked;
    const regex = new RegExp(rule.regex.source, rule.regex.flags);
    let updated = "";
    const updatedIndexMap = [];
    let copiedThrough = 0;
    let match;

    while ((match = regex.exec(searchTarget)) !== null) {
      const matchStart = match.index;
      const matchEnd = matchStart + match[0].length;
      updated += masked.slice(copiedThrough, matchStart);
      for (let i = copiedThrough; i < matchStart; i += 1) {
        updatedIndexMap.push(indexMap[i]);
      }

      const rawMatchedValue = rule.group ? match[rule.group] : match[0];
      const valueOffset = rule.group ? match[0].lastIndexOf(rawMatchedValue) : 0;
      const valueStart = matchStart + valueOffset;
      const valueLength = rawMatchedValue.length;
      const value = masked.slice(valueStart, valueStart + valueLength);
      const originalStart = indexMap[valueStart];
      const originalEnd = indexMap[valueStart + valueLength - 1] + 1;
      const reason = resolveRuleReason(rule, match, valueOffset);

      let replacementToken;
      if (rule.type === "PERSON") {
        const placeholder = `\uE000P${personMatchCounter++}\uE001`;
        personMatches.push({
          placeholder,
          original: value.trim(),
          start: originalStart,
          end: originalEnd,
          reason: reason || "matched name",
        });
        replacementToken = placeholder;
      } else {
        replacementToken = getNonPersonToken(rule.type, value, originalStart, originalEnd, reason);
      }

      const replacement = rule.group
        ? masked.slice(matchStart, valueStart) +
          replacementToken +
          masked.slice(valueStart + valueLength, matchEnd)
        : replacementToken;
      updated += replacement;
      for (let i = 0; i < replacement.length; i += 1) {
        updatedIndexMap.push(originalStart);
      }
      copiedThrough = matchEnd;
      if (!regex.global) break;
      if (match[0] === "") regex.lastIndex += 1;
    }

    if (copiedThrough > 0) {
      updated += masked.slice(copiedThrough);
      for (let i = copiedThrough; i < masked.length; i += 1) {
        updatedIndexMap.push(indexMap[i]);
      }
      masked = updated;
      indexMap = updatedIndexMap;
    }
  }

  for (const rule of [...customPatterns, ...PATTERNS]) {
    if (rule.optional && !enableOptional.includes(rule.type)) continue;
    applyRule(rule);
  }

  const gazetteerSet = !enableGazetteer
    ? null
    : options.gazetteer
      ? new Set(
          [...options.gazetteer].map((entry) => entry.normalize("NFC").toLowerCase().trim()),
        )
      : cachedGazetteerSet;

  // Hinglish and Devanagari name cues (likely tier)
  if (enableCues) {
    const cueSpans = extractCueSpans(masked, gazetteerSet);
    applyPersonSpans(cueSpans);
  }

  // Starter gazetteer + ambiguous name detection
  let ambiguousFindings = [];
  if (enableGazetteer) {
    const { maskedSpans: gazetteerSpans, ambiguous: rawAmbiguous } =
      extractGazetteerSpans(masked, gazetteerSet);
    ambiguousFindings = rawAmbiguous.map((entry) => ({
      value: entry.value,
      type: "PERSON",
      start: indexMap[entry.start],
      end: indexMap[entry.end - 1] + 1,
    }));
    applyPersonSpans(gazetteerSpans);
  }

  // Repeat COMPANY values (from current findings and existingTokenMap)
  const companyCandidates = [
    ...existingCompanyValues,
    ...findings.filter((f) => f.type === "COMPANY").map((f) => f.original),
  ];
  const seenCompanies = new Set();
  for (const company of companyCandidates) {
    const lower = company.toLowerCase();
    if (seenCompanies.has(lower)) continue;
    seenCompanies.add(lower);

    const phrase = company
      .trim()
      .split(/\s+/)
      .map((part) => escapeRegExp(part))
      .join("[ \\t]+");
    applyRule({
      type: "COMPANY",
      reason: "repeated in message",
      regex: wordBoundaryRegex(phrase, "giu"),
    });
  }

  // Collect all PERSON full names and single-word parts (both existing and newly matched)
  const allPersonStrings = [
    ...existingPersonEntries.map((entry) => entry.value),
    ...personMatches.map((entry) => entry.original),
  ];

  // Multi-word full names (e.g. "priya sharma")
  const fullNameWordsMap = new Map(); // fullKey (lower) -> array of words (lower)
  for (const nameStr of allPersonStrings) {
    const stripped = stripHonorific(nameStr);
    const words = stripped.normalize("NFC").toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      const fullKey = words.join(" ");
      if (!fullNameWordsMap.has(fullKey)) {
        fullNameWordsMap.set(fullKey, words);
      }
    }
  }

  // Repeated PERSON matching in text:
  // First match multi-word full names (longest first), then single-word name parts (longest first).
  const fullPhrases = [
    ...new Set(
      allPersonStrings
        .map((val) => stripHonorific(val))
        .filter((val) => val.split(/\s+/).length >= 2),
    ),
  ].sort((a, b) => b.length - a.length);
  const singlePartCandidates = [
    ...new Set(
      allPersonStrings.flatMap((val) => getNameWords(val)),
    ),
  ].sort((a, b) => b.length - a.length);

  const seenRepeatedPerson = new Set();
  for (const candidate of [...fullPhrases, ...singlePartCandidates]) {
    const key = candidate.normalize("NFC").toLowerCase();
    if (seenRepeatedPerson.has(key)) continue;
    seenRepeatedPerson.add(key);

    const phrase = candidate
      .trim()
      .split(/\s+/)
      .map((part) => escapeRegExp(part))
      .join("[ \\t]+");
    applyRule({
      type: "PERSON",
      reason: "repeated in message",
      regex: wordBoundaryRegex(phrase, "giu"),
    });
  }

  // Resolve entity key for any PERSON string
  function getPersonEntityKey(nameStr) {
    const words = getAllNameWordsLower(nameStr);
    if (words.length >= 2) {
      return `FULL:${words.join(" ")}`;
    }
    if (words.length === 1) {
      const part = words[0];
      const matchingFullKeys = [];
      for (const [fullKey, fullWords] of fullNameWordsMap.entries()) {
        if (fullWords.includes(part)) {
          matchingFullKeys.push(fullKey);
        }
      }
      if (matchingFullKeys.length === 1) {
        return `FULL:${matchingFullKeys[0]}`;
      }
      return `SINGLE:${part}`;
    }
    return `RAW:${nameStr.trim().normalize("NFC").toLowerCase()}`;
  }

  // Assign existing PERSON tokens to entity keys first
  const entityToToken = new Map();
  for (const { token, value } of existingPersonEntries) {
    const entityKey = getPersonEntityKey(value);
    if (!entityToToken.has(entityKey)) {
      entityToToken.set(entityKey, token);
      if (!tokenReasons[token]) {
        tokenReasons[token] = "previously masked in conversation";
      }
    }
  }

  // Assign/update tokens for matched PERSON occurrences in text order
  const placeholderToToken = new Map();
  for (const match of personMatches) {
    const entityKey = getPersonEntityKey(match.original);
    let token = entityToToken.get(entityKey);
    if (!token) {
      counters.PERSON = (counters.PERSON || 0) + 1;
      token = `[[PERSON_${counters.PERSON}]]`;
      entityToToken.set(entityKey, token);
      tokenMap[token] = match.original;
      tokenReasons[token] = match.reason || "matched name";
    } else {
      if (isBetterCanonicalName(match.original, tokenMap[token])) {
        tokenMap[token] = match.original;
      }
      if (
        match.reason &&
        match.reason !== "repeated in message" &&
        (!tokenReasons[token] || tokenReasons[token] === "previously masked in conversation")
      ) {
        tokenReasons[token] = match.reason;
      }
    }
    placeholderToToken.set(match.placeholder, token);
    findings.push({
      token,
      type: "PERSON",
      original: match.original,
      start: match.start,
      end: match.end,
      reason: match.reason,
    });
  }

  // Replace placeholders with resolved PERSON tokens
  if (personMatches.length > 0) {
    masked = masked.replace(/\uE000P(\d+)\uE001/g, (placeholder) => {
      return placeholderToToken.get(placeholder) || placeholder;
    });
  }

  // Sort findings by original position for deterministic occurrence order
  findings.sort((a, b) => a.start - b.start);

  // Drop any ambiguous suggestion that was later masked via propagation
  const ambiguousSuggestions = ambiguousFindings.filter(
    (cand) => !findings.some((f) => f.start <= cand.start && f.end >= cand.end),
  );

  // Build non-enumerable restore history so unhiding restores each occurrence's original spelling
  const priorHistory = Array.isArray(existingTokenMap[RESTORE_HISTORY])
    ? existingTokenMap[RESTORE_HISTORY]
    : [];
  const nextHistory = [
    ...priorHistory,
    {
      maskedText: masked,
      occurrences: findings.map((finding) => ({
        token: finding.token,
        original: finding.original,
      })),
    },
  ];
  Object.defineProperty(tokenMap, RESTORE_HISTORY, {
    value: nextHistory,
    enumerable: false,
    configurable: true,
  });

  return { maskedText: masked, tokenMap, tokenReasons, findings, ambiguousSuggestions };
}