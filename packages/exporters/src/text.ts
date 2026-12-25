/** One line, whatever people typed. \p{Cs} is half a surrogate pair, left over when a program cut a text. */
export function oneLine(text: string): string {
  return text.replace(/[\s\p{Cc}\p{Cs}]+/gu, ' ').trim();
}

/** Several lines, but nothing that would steer the terminal of whoever looks at the file. */
export function plainLines(text: string): string {
  return text.replace(/\r\n?/g, '\n').replace(/(?![\n\t])[\p{Cc}\p{Cs}]/gu, '').trim();
}
