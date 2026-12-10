import { describe, it, expect } from 'vitest';
import { normalizeWithMap, normalizeQuote, findQuote } from './normalize';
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
});
