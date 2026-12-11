import { PATTERNS } from "./patterns.js";
/**
 * maskText("Mail rahul@x.com", { enableOptional: ["AMOUNT"] })
 * returns { maskedText, tokenMap, findings }
 *   tokenMap: { "[EMAIL_1]": "rahul@x.com" }   <- keep this in the browser ONLY
 *   findings: [{ token, type, original }]      <- for showing in the UI
 */
export function maskText(text, options = {}) {
  const enableOptional = options.enableOptional || [];
  const tokenMap = {};      // token -> original value
  const valueToToken = {};  // "TYPE:value" -> token (same value = same token)
  const counters = {};      // TYPE -> how many so far
  const findings = [];
  function getToken(type, value) {
    const key = type + ":" + value.trim().toLowerCase();
    if (valueToToken[key]) return valueToToken[key];
    counters[type] = (counters[type] || 0) + 1;
    const token = `[${type}_${counters[type]}]`;
    valueToToken[key] = token;
    tokenMap[token] = value.trim();
    findings.push({ token, type, original: value.trim() });
    return token;
  }
  let masked = text;
  for (const rule of PATTERNS) {
    if (rule.optional && !enableOptional.includes(rule.type)) continue;
    masked = masked.replace(rule.regex, (...args) => {
      const match = args[0];
      if (rule.group) {
        const captured = args[rule.group];
        return match.replace(captured, getToken(rule.type, captured));
      }
      return getToken(rule.type, match);
    });
  }
  return { maskedText: masked, tokenMap, findings };
}