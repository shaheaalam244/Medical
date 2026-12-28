import { describe, expect, it } from 'vitest';
import { formatInr, formatPublicPrice } from '../../src/lib/api';
import { COPY, pickLocalized } from '../../src/lib/i18n';
import { languageButtons, publicLanguages } from '../../src/components/PublicNavbar';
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

    const allEnabled = { enableHindi: true, enableMarathi: true, showLanguageSwitch: true } as never;
    expect(languageButtons(allEnabled, 'en')).toEqual(['hi', 'mr']);
    expect(languageButtons(allEnabled, 'hi')).toEqual(['en', 'mr']);
    expect(languageButtons(allEnabled, 'mr')).toEqual(['en', 'hi']);

    const hiOnly = { enableHindi: true, enableMarathi: false, showLanguageSwitch: true } as never;
    expect(languageButtons(hiOnly, 'en')).toEqual(['hi']);
    expect(languageButtons(hiOnly, 'hi')).toEqual(['en']);

    const mrOnly = { enableHindi: false, enableMarathi: true, showLanguageSwitch: true } as never;
    expect(languageButtons(mrOnly, 'en')).toEqual(['mr']);
    expect(languageButtons(mrOnly, 'mr')).toEqual(['en']);

    expect(languageButtons({ enableHindi: false, enableMarathi: false, showLanguageSwitch: true } as never, 'en')).toEqual([]);
    expect(languageButtons({ enableHindi: true, enableMarathi: true, showLanguageSwitch: false } as never, 'en')).toEqual([]);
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
