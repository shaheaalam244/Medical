import { describe, expect, it } from 'vitest';
import { formatInr, formatPublicPrice } from '../../src/lib/api';
import { COPY, pickLocalized } from '../../src/lib/i18n';
import { publicLanguages } from '../../src/components/PublicNavbar';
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

  it('has matching keys for English, Hindi, and Marathi translations', () => {
    const enKeys = Object.keys(COPY.en).sort();
    const hiKeys = Object.keys(COPY.hi).sort();
    const mrKeys = Object.keys(COPY.mr).sort();
    expect(enKeys).toEqual(hiKeys);
    expect(enKeys).toEqual(mrKeys);
    expect(pickLocalized('mr', 'Store', 'स्टोर', 'स्टोअर')).toBe('स्टोअर');
    expect(pickLocalized('mr', 'Store', 'स्टोर', '')).toBe('Store');
    expect(formatPublicPrice(0, 'mr')).toBe('किंमत उपलब्ध नाही');
    expect(publicLanguages({ enableHindi: true, enableMarathi: true, showLanguageSwitch: true } as never)).toEqual(['en', 'hi', 'mr']);
    expect(publicLanguages({ enableHindi: false, enableMarathi: true, showLanguageSwitch: true } as never)).toEqual(['en', 'mr']);
    expect(publicLanguages({ enableHindi: true, enableMarathi: false, showLanguageSwitch: false } as never)).toEqual(['en']);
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
