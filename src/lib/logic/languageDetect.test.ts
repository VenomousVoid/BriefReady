import { describe, expect, it } from 'vitest';
import { detectInputLanguage, isMostlyDevanagari } from './languageDetect';

describe('detectInputLanguage', () => {
  it('detects English inputs as english', () => {
    expect(detectInputLanguage('')).toBe('english');
    expect(
      detectInputLanguage('Hi, we need a modern 5-page website for our cafe with a contact form and gallery by June 20.'),
    ).toBe('english');
  });

  it('detects romanized Hinglish, Devanagari, and mixed inputs as hinglish', () => {
    expect(detectInputLanguage('bhai mera naam rohit hai, cafe ka website banana hai jaldi')).toBe('hinglish');
    expect(detectInputLanguage('मुझे अपने स्कूल के लिए एक वेबसाइट चाहिए।')).toBe('hinglish');
    expect(detectInputLanguage('Need a bakery logo, budget 50 hazaar aur 3 revisions chahiye.')).toBe('hinglish');
  });
});

describe('isMostlyDevanagari', () => {
  it('returns true only when Devanagari characters outnumber Latin characters', () => {
    expect(isMostlyDevanagari('अपने स्कूल के लिए एक वेबसाइट चाहिए')).toBe(true);
    expect(isMostlyDevanagari('cafe ka website banana hai')).toBe(false);
    expect(isMostlyDevanagari('Need a modern cafe website')).toBe(false);
    expect(isMostlyDevanagari(undefined)).toBe(false);
  });
});
