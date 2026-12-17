import { describe, it, expect } from 'vitest';
import {
  clampCodePoints,
  countCodePoints,
  findQuote,
  MAX_INPUT_LENGTH,
  normalizeQuote,
  normalizeWithMap,
} from './normalize';
import { verifyQuotes, verifyQuotesDetailed } from './verifyQuotes';
import { masked, extractResponse } from '../../fixtures/cafe';
import type { ExtractResponse } from '../../types';

describe('normalize', () => {
  it('handles case and space variations', () => {
    const result = normalizeWithMap('Hello   WORLD\n\tTest');
    expect(result.norm).toBe('hello world test');
  });

  it('maps curly quotes to straight', () => {
    const result = normalizeWithMap('\u201CHello\u201D and \u2018world\u2019');
    expect(result.norm).toBe('"hello" and \'world\'');
  });

  it('drops zero-width chars', () => {
    const result = normalizeWithMap('he\u200Bllo\uFEFFworld');
    expect(result.norm).toBe('helloworld');
  });

  it('handles composed vs decomposed accents', () => {
    // é as single char vs e + combining acute
    const composed = 'café';
    const decomposed = 'cafe\u0301';
    expect(normalizeQuote(composed)).toBe(normalizeQuote(decomposed));
  });

  it('maps spans to original text', () => {
    const original = 'Hello   WORLD';
    const result = normalizeWithMap(original);
    
    // 'h' at position 0 in norm maps to position 0 in original
    expect(result.starts[0]).toBe(0);
    expect(result.ends[0]).toBe(1);
    
    // 'w' at position 6 in norm maps to position 8 in original
    const wIdx = result.norm.indexOf('w');
    expect(result.starts[wIdx]).toBe(8);
    expect(result.ends[wIdx]).toBe(9);
  });

  it('rejects empty or very short quotes', () => {
    expect(findQuote('some text', '')).toBeNull();
    expect(findQuote('some text', 'ab')).toBeNull();
  });

  it('allows single words like Menu', () => {
    const result = findQuote('Menu and gallery', 'Menu');
    expect(result).toEqual({ start: 0, end: 4 });
  });
});

describe('verifyQuotes', () => {
  it('flags invented tokens', () => {
    const response: ExtractResponse = {
      projectType: 'website',
      items: [
        {
          id: 'bad',
          category: 'feature',
          field: 'contact',
          text: 'Email [[EMAIL_99]]',
          quote: 'email',
          unclear: false,
        },
      ],
    };

    const result = verifyQuotesDetailed(response, 'send an email');
    expect(result.failedIds).toContain('bad');
    expect(result.response.items[0].unclear).toBe(true);
  });

  it('accepts real tokens from maskedText', () => {
    const response: ExtractResponse = {
      projectType: 'website',
      items: [
        {
          id: 'good',
          category: 'feature',
          field: 'contact',
          text: 'Call [[PERSON_1]]',
          quote: 'Call [[PERSON_1]]',
          unclear: false,
        },
      ],
    };

    const result = verifyQuotesDetailed(response, masked);
    expect(result.failedIds).not.toContain('good');
    expect(result.response.items[0].unclear).toBe(false);
  });

  it('does not mutate input', () => {
    const original = JSON.parse(JSON.stringify(extractResponse));
    verifyQuotes(extractResponse, masked);
    expect(extractResponse).toEqual(original);
  });

  it('marks downgraded items', () => {
    const response: ExtractResponse = {
      projectType: 'website',
      items: [
        {
          id: 'downgrade',
          category: 'feature',
          field: 'other',
          text: 'Not found',
          quote: 'this quote does not exist',
          unclear: false,
        },
      ],
    };

    const result = verifyQuotesDetailed(response, masked);
    expect(result.downgradedIds).toContain('downgrade');
  });

  it('passes all cafe fixture items unchanged', () => {
    const result = verifyQuotes(extractResponse, masked);
    expect(result.items).toEqual(extractResponse.items);
  });

  it('verifies Devanagari quotes across NFC vs decomposed forms', () => {
    // \u0958 (precomposed क़) vs \u0915\u093C (decomposed क + nukta) and \u095F vs \u092F\u093C
    const sourceDecomposed = 'मुझे \u0915\u093Cानूनी वेबसाइट और फोटो गैलरी चाहिए।';
    const quoteComposed = '\u0958ानूनी वेबसाइट';
    const response: ExtractResponse = {
      projectType: 'website',
      items: [
        {
          id: 'legal-site',
          category: 'deliverable',
          field: 'website',
          text: 'Legal website',
          quote: quoteComposed,
          unclear: false,
        },
      ],
    };

    const result = verifyQuotesDetailed(response, sourceDecomposed);
    expect(result.failedIds).toEqual([]);
    expect(result.response.items[0].unclear).toBe(false);
    const span = findQuote(sourceDecomposed, quoteComposed);
    expect(span).toEqual({ start: 5, end: 20 });
    expect(sourceDecomposed.slice(span!.start, span!.end)).toBe('\u0915\u093Cानूनी वेबसाइट');
  });

  it('verifies Hinglish and Devanagari quotes despite extra spaces, curly quotes, and zero-width characters', () => {
    const source = '\uFEFFbhai\u200B   \u201Ccafe\u200C ka   website\u201D\u200D banana   hai, \u2018फोटो\u200D   गैलरी\u2019 chahiye';
    const response: ExtractResponse = {
      projectType: 'website',
      items: [
        {
          id: 'website',
          category: 'deliverable',
          field: 'website',
          text: 'Cafe website',
          quote: '"cafe ka website" banana hai',
          unclear: false,
        },
        {
          id: 'gallery',
          category: 'feature',
          field: 'other',
          text: 'Photo gallery',
          quote: "'फोटो गैलरी'",
          unclear: false,
        },
      ],
    };

    const result = verifyQuotesDetailed(response, source);
    expect(result.failedIds).toEqual([]);
    expect(result.response.items.every((item) => !item.unclear)).toBe(true);
  });

  it('handles zero-width characters interleaved with combining marks under NFC', () => {
    expect(normalizeQuote('cafe\u200B\u0301 website')).toBe(normalizeQuote('café website'));
    expect(findQuote('café website', 'cafe\u200B\u0301')).toEqual({ start: 0, end: 4 });
  });

  it('fails and downgrades when the model translates or transliterates a quote', () => {
    const hinglishSource = 'bhai cafe ka website banana hai jaldi, photo gallery chahiye';
    const devanagariSource = 'मुझे अपने स्कूल के लिए एक वेबसाइट चाहिए।';

    const response: ExtractResponse = {
      projectType: 'website',
      items: [
        {
          id: 'translated',
          category: 'deliverable',
          field: 'website',
          text: 'Cafe website',
          quote: 'need to build a cafe website quickly',
          unclear: false,
        },
        {
          id: 'transliterated',
          category: 'deliverable',
          field: 'website',
          text: 'School website',
          quote: 'mujhe apne school ke liye ek website chahiye',
          unclear: false,
        },
      ],
    };

    const hinglishResult = verifyQuotesDetailed(
      { projectType: 'website', items: [response.items[0]] },
      hinglishSource,
    );
    expect(hinglishResult.failedIds).toEqual(['translated']);
    expect(hinglishResult.downgradedIds).toEqual(['translated']);
    expect(hinglishResult.response.items[0].unclear).toBe(true);

    const devanagariResult = verifyQuotesDetailed(
      { projectType: 'website', items: [response.items[1]] },
      devanagariSource,
    );
    expect(devanagariResult.failedIds).toEqual(['transliterated']);
    expect(devanagariResult.downgradedIds).toEqual(['transliterated']);
    expect(devanagariResult.response.items[0].unclear).toBe(true);
  });

  it('fails and downgrades when a Hinglish item invents a placeholder', () => {
    const hinglishMasked = 'bhai mera naam [[PERSON_1]] hai, cafe ka website banana hai';
    const response: ExtractResponse = {
      projectType: 'website',
      items: [
        {
          id: 'invented-in-quote',
          category: 'constraint',
          field: 'contact',
          text: 'Call client',
          quote: '[[PHONE_1]] pe call',
          unclear: false,
        },
        {
          id: 'invented-in-text',
          category: 'deliverable',
          field: 'website',
          text: 'Website for [[COMPANY_1]]',
          quote: 'cafe ka website banana hai',
          unclear: false,
        },
      ],
    };

    const result = verifyQuotesDetailed(response, hinglishMasked);
    expect(result.failedIds).toEqual(['invented-in-quote', 'invented-in-text']);
    expect(result.response.items.every((item) => item.unclear)).toBe(true);
  });
});

describe('code-point length helpers', () => {
  it('counts and clamps Unicode code points identically for Devanagari and surrogate pairs', () => {
    const devanagari = 'नमस्ते'; // 6 code points
    expect(countCodePoints(devanagari)).toBe(6);

    const withEmoji = 'अ🙏ब'; // 3 code points, 4 UTF-16 code units
    expect(withEmoji.length).toBe(4);
    expect(countCodePoints(withEmoji)).toBe(3);
    expect(clampCodePoints(withEmoji, 2)).toBe('अ🙏');
    expect(MAX_INPUT_LENGTH).toBe(5000);
  });
});
