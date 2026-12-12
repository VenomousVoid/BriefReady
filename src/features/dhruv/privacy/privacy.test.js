import { afterEach, describe, expect, it, vi } from 'vitest';
import { extract } from '../../../lib/api';
import { runPipeline } from '../../../lib/logic/pipeline';
import { mask, restore } from '../privacyAdapter';
import { maskText, restoreText } from './index.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('privacy masking', () => {
  it('round-trips double-bracket tokens without leaving brackets behind', () => {
    const raw = 'Email priya@example.com and call 9876543210.';
    const result = maskText(raw);

    expect(result.maskedText).toContain('[[EMAIL_1]]');
    expect(result.maskedText).toContain('[[PHONE_1]]');
    expect(restoreText(result.maskedText, result.tokenMap)).toBe(raw);
  });

  it('masks UPI IDs and reports offsets in the original text', () => {
    const raw = 'Email user@example.com. Pay rahul@okaxis today and call 9876543210.';
    const result = mask(raw);

    expect(result.maskedText).toContain('[[UPI_1]]');
    expect(result.suggestions).toContainEqual({
      start: raw.indexOf('rahul@okaxis'),
      end: raw.indexOf('rahul@okaxis') + 'rahul@okaxis'.length,
      value: 'rahul@okaxis',
      type: 'UPI',
    });
    expect(result.suggestions).toContainEqual({
      start: raw.indexOf('9876543210'),
      end: raw.indexOf('9876543210') + '9876543210'.length,
      value: '9876543210',
      type: 'PHONE',
    });
    expect(restore(result.maskedText, result.tokenMap)).toBe(raw);
  });

  it('maps URL findings to LINK suggestions', () => {
    const result = mask('Visit https://example.com today.');

    expect(result.suggestions).toContainEqual({
      start: 6,
      end: 25,
      value: 'https://example.com',
      type: 'LINK',
    });
  });

  it('hides all exact occurrences and restores them for display', () => {
    const raw = 'Contact Rohan or Rohan again.';
    const result = mask(raw, false, ['Rohan']);

    expect(result.maskedText).toBe('Contact [[CUSTOM_1]] or [[CUSTOM_1]] again.');
    expect(result.suggestions).toHaveLength(2);
    expect(restore(result.maskedText, result.tokenMap)).toBe(raw);
  });

  it('sends only masked text in the extraction request and verifies quotes while masked', async () => {
    const raw = 'Please call Mr. Rohan at 9876543210 about the website.';
    const maskedResult = mask(raw);
    const response = {
      projectType: 'website',
      items: [{
        id: 'contact',
        category: 'feature',
        field: 'contact',
        text: 'Call [[PERSON_1]]',
        quote: 'call [[PERSON_1]]',
        unclear: false,
      }],
    };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => response,
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await runPipeline(maskedResult.maskedText);
    const request = JSON.parse(fetchMock.mock.calls[0][1].body);

    expect(request).toEqual({ maskedText: maskedResult.maskedText });
    expect(JSON.stringify(request)).not.toContain('Rohan');
    expect(JSON.stringify(request)).not.toContain('9876543210');
    expect(JSON.stringify(request)).not.toContain('tokenMap');
    expect(result.extractResponse.items[0].unclear).toBe(false);
    expect(restore(result.extractResponse.items[0].quote, maskedResult.tokenMap))
      .toBe('call Mr. Rohan');
  });

  it('extract API request body has no token map field', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ projectType: 'generic', items: [] }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await extract('Request with [[PHONE_1]]');

    expect(fetchMock.mock.calls[0][1].body).toBe(
      JSON.stringify({ maskedText: 'Request with [[PHONE_1]]' }),
    );
  });
});
