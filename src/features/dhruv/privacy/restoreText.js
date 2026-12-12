const TOKEN_REGEX = /\[\[\s*([A-Za-z_]+_\d+)\s*\]\]/g;

export function restoreText(text, tokenMap) {
  if (typeof text !== "string") return text;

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