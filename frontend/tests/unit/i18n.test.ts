import { describe, expect, it } from 'vitest';
import { formatInr } from '../../src/lib/api';
import { COPY } from '../../src/lib/i18n';
import {
  isWhitespaceOnly,
  normalizeMultiline,
  normalizeSingleLine,
  stripLeadingWhitespace,
} from '../../src/lib/normalize';

describe('Frontend utilities', () => {
  it('formats paise into INR cleanly', () => {
    expect(formatInr(3376)).toBe('₹33.76');
    expect(formatInr(20500)).toBe('₹205.00');
  });

  it('has matching keys for English and Hindi translations', () => {
    const enKeys = Object.keys(COPY.en).sort();
    const hiKeys = Object.keys(COPY.hi).sort();
    expect(enKeys).toEqual(hiKeys);
  });

  it('normalizes whitespace without breaking internal spaces or Hindi text', () => {
    expect(stripLeadingWhitespace('   \u00A0Hello ')).toBe('Hello ');
    expect(normalizeSingleLine('   TEST-UP-LKO-20-001   ')).toBe('TEST-UP-LKO-20-001');
    expect(normalizeSingleLine('   Mohammad   Arif   Ansari   ')).toBe('Mohammad Arif Ansari');
    expect(normalizeSingleLine('   Al-Shifa Medical Store   ')).toBe('Al-Shifa Medical Store');
    expect(normalizeSingleLine('   अंसारी   मेडिकल   स्टोर   ')).toBe('अंसारी मेडिकल स्टोर');
    expect(normalizeMultiline('  Line 1  \n\n\n\nLine 2  ')).toBe('Line 1\n\nLine 2');
    expect(isWhitespaceOnly('   \u00A0\t\n  ')).toBe(true);
  });
});
