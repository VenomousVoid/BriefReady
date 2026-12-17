export const WORD_CHAR_CLASS = "[\\p{L}\\p{M}\\p{N}_]";
export const WB_START = `(?<!${WORD_CHAR_CLASS})`;
export const WB_END = `(?!${WORD_CHAR_CLASS})`;

export function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function wordBoundaryRegex(pattern, flags = "u") {
  const normalizedFlags = flags.includes("u") ? flags : `${flags}u`;
  return new RegExp(`${WB_START}(?:${pattern})${WB_END}`, normalizedFlags);
}

export function toAsciiDigits(text) {
  return text.replace(/[\u0966-\u096F]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x0966 + 48),
  );
}
