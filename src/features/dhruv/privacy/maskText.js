import { COMMON_NON_NAME_WORDS, PATTERNS } from "./patterns.js";

const NON_NAME_SET = new Set(COMMON_NON_NAME_WORDS.map((word) => word.toLowerCase()));
const HONORIFIC_RE = /^(?:Mr|Mrs|Ms|Miss|Dr|Prof|Shri|Smt)\.?\s+/i;
const TOKEN_KEY_RE = /^\[\[([A-Z_]+)_(\d+)\]\]$/;

export const RESTORE_HISTORY = Symbol.for("briefready.restoreHistory");

function stripHonorific(value) {
  return value.trim().replace(HONORIFIC_RE, "").replace(/\s+/g, " ");
}

function getNameWords(value) {
  return stripHonorific(value)
    .split(/\s+/)
    .filter((word) => word.length > 1 && !NON_NAME_SET.has(word.toLowerCase()));
}

function getAllNameWordsLower(value) {
  return stripHonorific(value)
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

  const candCap = /^[A-Z]/.test(candStripped);
  const currCap = /^[A-Z]/.test(currStripped);
  if (candCap !== currCap) return candCap;

  return false;
}

/**
 * maskText("Mail rahul@x.com", { enableOptional: ["AMOUNT"] })
 * returns { maskedText, tokenMap, findings }
 *   tokenMap: { "[[EMAIL_1]]": "rahul@x.com" } <- keep this in the browser ONLY
 *   findings: [{ token, type, original, start, end }]
 */
export function maskText(text, options = {}) {
  const enableOptional = options.enableOptional || [];
  const existingTokenMap = options.existingTokenMap || {};
  const existingTokens = options.existingTokens || [];
  const tokenMap = { ...existingTokenMap }; // token -> canonical value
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

  function getNonPersonToken(type, value, start, end) {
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
    }
    findings.push({ token, type, original: normalizedValue, start, end });
    return token;
  }

  let masked = text;
  const allCustomValues = [...new Set([...(options.customValues || []), ...existingCustomValues])]
    .filter((value) => value.trim());
  const customPatterns = allCustomValues.map((value) => ({
    type: "CUSTOM",
    regex: new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"),
  }));

  // Track provisional PERSON placeholders so we can merge name parts unambiguously
  const personMatches = []; // { placeholder, original, start, end }
  let personMatchCounter = 0;

  function applyRule(rule) {
    const regex = new RegExp(rule.regex.source, rule.regex.flags);
    let updated = "";
    let updatedIndexMap = [];
    let copiedThrough = 0;
    let match;

    while ((match = regex.exec(masked)) !== null) {
      const matchStart = match.index;
      const matchEnd = matchStart + match[0].length;
      updated += masked.slice(copiedThrough, matchStart);
      updatedIndexMap.push(...indexMap.slice(copiedThrough, matchStart));

      const value = rule.group ? match[rule.group] : match[0];
      const valueStart = matchStart + (rule.group ? match[0].lastIndexOf(value) : 0);
      const originalStart = indexMap[valueStart];
      const originalEnd = indexMap[valueStart + value.length - 1] + 1;

      let replacementToken;
      if (rule.type === "PERSON") {
        const placeholder = `\uE000P${personMatchCounter++}\uE001`;
        personMatches.push({
          placeholder,
          original: value.trim(),
          start: originalStart,
          end: originalEnd,
        });
        replacementToken = placeholder;
      } else {
        replacementToken = getNonPersonToken(rule.type, value, originalStart, originalEnd);
      }

      const replacement = rule.group
        ? match[0].slice(0, valueStart - matchStart) +
          replacementToken +
          match[0].slice(valueStart - matchStart + value.length)
        : replacementToken;
      updated += replacement;
      updatedIndexMap.push(...Array(replacement.length).fill(originalStart));
      copiedThrough = matchEnd;
      if (!regex.global) break;
      if (match[0] === "") regex.lastIndex += 1;
    }

    if (copiedThrough > 0) {
      updated += masked.slice(copiedThrough);
      updatedIndexMap.push(...indexMap.slice(copiedThrough));
      masked = updated;
      indexMap = updatedIndexMap;
    }
  }

  for (const rule of [...customPatterns, ...PATTERNS]) {
    if (rule.optional && !enableOptional.includes(rule.type)) continue;
    applyRule(rule);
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
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("[ \\t]+");
    applyRule({
      type: "COMPANY",
      regex: new RegExp(`\\b${phrase}\\b`, "gi"),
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
    const words = stripped.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      const fullKey = words.join(" ");
      if (!fullNameWordsMap.has(fullKey)) {
        fullNameWordsMap.set(fullKey, words);
      }
    }
  }

  // Repeated PERSON matching in text:
  // First match multi-word full names, then single-word name parts (longest first).
  const fullPhrases = [
    ...new Set(
      allPersonStrings
        .map((val) => stripHonorific(val))
        .filter((val) => val.split(/\s+/).length >= 2),
    ),
  ];
  const singlePartCandidates = [
    ...new Set(
      allPersonStrings.flatMap((val) => getNameWords(val)),
    ),
  ].sort((a, b) => b.length - a.length);

  const seenRepeatedPerson = new Set();
  for (const candidate of [...fullPhrases, ...singlePartCandidates]) {
    const key = candidate.toLowerCase();
    if (seenRepeatedPerson.has(key)) continue;
    seenRepeatedPerson.add(key);

    const phrase = candidate
      .trim()
      .split(/\s+/)
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("[ \\t]+");
    applyRule({
      type: "PERSON",
      regex: new RegExp(`\\b${phrase}\\b`, "gi"),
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
    return `RAW:${nameStr.trim().toLowerCase()}`;
  }

  // Assign existing PERSON tokens to entity keys first
  const entityToToken = new Map();
  for (const { token, value } of existingPersonEntries) {
    const entityKey = getPersonEntityKey(value);
    if (!entityToToken.has(entityKey)) {
      entityToToken.set(entityKey, token);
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
    } else if (isBetterCanonicalName(match.original, tokenMap[token])) {
      tokenMap[token] = match.original;
    }
    placeholderToToken.set(match.placeholder, token);
    findings.push({
      token,
      type: "PERSON",
      original: match.original,
      start: match.start,
      end: match.end,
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

  return { maskedText: masked, tokenMap, findings };
}