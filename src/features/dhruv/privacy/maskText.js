import { COMMON_NON_NAME_WORDS, PATTERNS } from "./patterns.js";

const NON_NAME_SET = new Set(COMMON_NON_NAME_WORDS.map((word) => word.toLowerCase()));
/**
 * maskText("Mail rahul@x.com", { enableOptional: ["AMOUNT"] })
 * returns { maskedText, tokenMap, findings }
 *   tokenMap: { "[[EMAIL_1]]": "rahul@x.com" } <- keep this in the browser ONLY
 *   findings: [{ token, type, original, start, end }]
 */
export function maskText(text, options = {}) {
  const enableOptional = options.enableOptional || [];
  const tokenMap = {};      // token -> original value
  const valueToToken = {};  // "TYPE:value" -> token (same value = same token)
  const counters = {};      // TYPE -> how many so far
  const findings = [];
  let indexMap = Array.from({ length: text.length }, (_, index) => index);
  function getToken(type, value, start, end) {
    const normalizedValue = value.trim();
    const key = type + ":" +
      (type === "PERSON" || type === "COMPANY" ? normalizedValue : normalizedValue.toLowerCase());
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
  const customPatterns = (options.customValues || [])
    .filter((value) => value.trim())
    .map((value) => ({
      type: "CUSTOM",
      regex: new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"),
    }));
  for (const rule of [...customPatterns, ...PATTERNS]) {
    if (rule.optional && !enableOptional.includes(rule.type)) continue;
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
      const token = getToken(rule.type, value, originalStart, originalEnd);
      const replacement = rule.group
        ? match[0].slice(0, valueStart - matchStart) +
          token +
          match[0].slice(valueStart - matchStart + value.length)
        : token;
      updated += replacement;
      updatedIndexMap.push(...Array(replacement.length).fill(originalStart));
      copiedThrough = matchEnd;
      if (!regex.global) break;
      if (match[0] === "") regex.lastIndex += 1;
    }

    if (copiedThrough === 0) {
      continue;
    }
    updated += masked.slice(copiedThrough);
    updatedIndexMap.push(...indexMap.slice(copiedThrough));
    masked = updated;
    indexMap = updatedIndexMap;
  }

  const repeatedValues = findings.flatMap(({ type, original }) => {
    if (type !== "PERSON" && type !== "COMPANY") return [];
    if (type === "COMPANY") return [{ type, value: original }];

    const name = original.replace(/^(?:Mr|Mrs|Ms|Miss|Dr|Prof|Shri|Smt)\.?\s+/i, "");
    return [...new Set([original, ...name.split(/\s+/)])]
      .filter((value) => value.length > 1 && !NON_NAME_SET.has(value.toLowerCase()))
      .map((value) => ({ type, value }));
  });
  const seenValues = new Set();
  for (const { type, value } of repeatedValues) {
    const key = `${type}:${value.toLowerCase()}`;
    if (seenValues.has(key)) continue;
    seenValues.add(key);

    const phrase = value.trim().split(/\s+/).map((part) =>
      part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    ).join("[ \\t]+");
    const regex = new RegExp(`\\b${phrase}\\b`, "gi");
    let updated = "";
    let updatedIndexMap = [];
    let copiedThrough = 0;
    let match;
    while ((match = regex.exec(masked)) !== null) {
      const matchStart = match.index;
      const matchEnd = matchStart + match[0].length;
      updated += masked.slice(copiedThrough, matchStart);
      updatedIndexMap.push(...indexMap.slice(copiedThrough, matchStart));

      const originalStart = indexMap[matchStart];
      const originalEnd = indexMap[matchEnd - 1] + 1;
      const token = getToken(type, match[0], originalStart, originalEnd);
      updated += token;
      updatedIndexMap.push(...Array(token.length).fill(originalStart));
      copiedThrough = matchEnd;
    }

    if (copiedThrough > 0) {
      updated += masked.slice(copiedThrough);
      updatedIndexMap.push(...indexMap.slice(copiedThrough));
      masked = updated;
      indexMap = updatedIndexMap;
    }
  }

  return { maskedText: masked, tokenMap, findings };
}