import { RESTORE_HISTORY } from "./maskText.js";

const TOKEN_REGEX = /\[\[\s*([A-Za-z_]+_\d+)\s*\]\]/g;

function restoreFromOccurrences(text, maskedText, occurrences, tokenMap) {
  // Build token positions inside maskedText so we can map a substring match to its exact occurrences
  const maskedTokens = [];
  let match;
  const regex = new RegExp(TOKEN_REGEX.source, "g");
  let occIndex = 0;
  while ((match = regex.exec(maskedText)) !== null) {
    const token = `[[${match[1].toUpperCase()}]]`;
    const occ = occurrences[occIndex];
    maskedTokens.push({
      start: match.index,
      end: match.index + match[0].length,
      token,
      original: occ && occ.token === token ? occ.original : tokenMap[token],
    });
    occIndex += 1;
  }

  if (text === maskedText) {
    let idx = 0;
    return text.replace(TOKEN_REGEX, (fullMatch, name) => {
      const token = `[[${name.toUpperCase()}]]`;
      const occ = maskedTokens[idx++];
      if (occ && occ.token === token && occ.original !== undefined) {
        return occ.original;
      }
      return tokenMap[token] !== undefined ? tokenMap[token] : fullMatch;
    });
  }

  // Try locating text as a substring of maskedText (exact first, then case-insensitive)
  const positions = [];
  let searchFrom = 0;
  while (searchFrom <= maskedText.length - text.length) {
    const foundAt = maskedText.indexOf(text, searchFrom);
    if (foundAt === -1) break;
    positions.push(foundAt);
    searchFrom = foundAt + 1;
  }

  if (positions.length === 0) {
    const lowerMasked = maskedText.toLowerCase();
    const lowerText = text.toLowerCase();
    searchFrom = 0;
    while (searchFrom <= lowerMasked.length - lowerText.length) {
      const foundAt = lowerMasked.indexOf(lowerText, searchFrom);
      if (foundAt === -1) break;
      positions.push(foundAt);
      searchFrom = foundAt + 1;
    }
  }

  if (positions.length === 0) {
    return null;
  }

  // Compute candidate restorations for each match position; only use if all match positions agree
  const candidates = positions.map((pos) => {
    const endPos = pos + text.length;
    const sliceTokens = maskedTokens.filter(
      (entry) => entry.start >= pos && entry.end <= endPos,
    );
    let idx = 0;
    return text.replace(TOKEN_REGEX, (fullMatch, name) => {
      const token = `[[${name.toUpperCase()}]]`;
      const occ = sliceTokens[idx++];
      if (tokenMap[token] === undefined) {
        return fullMatch;
      }
      if (occ && occ.token === token && occ.original !== undefined) {
        return occ.original;
      }
      return tokenMap[token];
    });
  });

  const first = candidates[0];
  if (candidates.every((candidate) => candidate === first)) {
    return first;
  }
  return null;
}

export function restoreText(text, tokenMap) {
  if (typeof text !== "string") return text;
  if (!text.includes("[[")) return text;

  const history = tokenMap && tokenMap[RESTORE_HISTORY];
  if (Array.isArray(history) && history.length > 0 && TOKEN_REGEX.test(text)) {
    TOKEN_REGEX.lastIndex = 0;
    // Check most recent entries first, or exact match first
    for (let i = history.length - 1; i >= 0; i -= 1) {
      if (text === history[i].maskedText) {
        const exactRestored = restoreFromOccurrences(
          text,
          history[i].maskedText,
          history[i].occurrences,
          tokenMap,
        );
        if (exactRestored !== null) return exactRestored;
      }
    }
    for (let i = history.length - 1; i >= 0; i -= 1) {
      const restored = restoreFromOccurrences(
        text,
        history[i].maskedText,
        history[i].occurrences,
        tokenMap,
      );
      if (restored !== null) return restored;
    }
  }

  return text.replace(TOKEN_REGEX, (match, name) => {
    const token = `[[${name.toUpperCase()}]]`;
    return tokenMap[token] !== undefined ? tokenMap[token] : match; // unknown token stays as is
  });
}

// Restores every string inside an object/array (e.g. the whole brief JSON)
export function restoreDeep(value, tokenMap) {
  if (typeof value === "string") return restoreText(value, tokenMap);
  if (Array.isArray(value)) return value.map((v) => restoreDeep(v, tokenMap));
  if (value && typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value)) out[key] = restoreDeep(value[key], tokenMap);
    return out;
  }
  return value;
}