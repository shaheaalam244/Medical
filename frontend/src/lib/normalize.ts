export function stripLeadingWhitespace(value: string): string {
  return value.replace(/\u00A0/g, ' ').replace(/^[\s\u00A0]+/, '');
}

export function normalizeSingleLine(value: string): string {
  return value
    .replace(/\u00A0/g, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim();
}

export function normalizeMultiline(value: string): string {
  return value
    .replace(/\u00A0/g, ' ')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function isWhitespaceOnly(value: string): boolean {
  return normalizeSingleLine(value).length === 0;
}
