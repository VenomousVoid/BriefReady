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

  it('masks repeated person names and name parts case-insensitively with one shared token and restores each occurrence spelling', () => {
    const raw = 'I am Aryan Mehta. Aryan Mehta, aryan mEhta, aryan and mEhta and Mehta, plus ARYAN; AryanMehta stays.';
    const result = maskText(raw);

    expect(restoreText(result.maskedText, result.tokenMap)).toBe(raw);
    expect(result.maskedText).not.toMatch(/\bAryan\b/i);
    expect(result.maskedText).not.toMatch(/\bMehta\b/i);
    expect(result.maskedText).toContain('AryanMehta');
    expect(Object.keys(result.tokenMap)).toEqual(['[[PERSON_1]]']);
    expect(result.tokenMap['[[PERSON_1]]']).toBe('Aryan Mehta');
  });

  it('shares one token for Priya Sharma, Priya, and priya and restores each occurrence spelling', () => {
    const raw = 'I am Priya Sharma. Priya will review, and email priya later.';
    const result = maskText(raw);

    expect(Object.keys(result.tokenMap)).toEqual(['[[PERSON_1]]']);
    expect(result.tokenMap['[[PERSON_1]]']).toBe('Priya Sharma');
    expect(result.maskedText).toBe('I am [[PERSON_1]]. [[PERSON_1]] will review, and email [[PERSON_1]] later.');
    expect(restoreText(result.maskedText, result.tokenMap)).toBe(raw);
    expect(restoreText('email [[PERSON_1]] later', result.tokenMap)).toBe('email priya later');
  });

  it('does not merge a name part that matches two different full names', () => {
    const raw = 'I am Priya Sharma. Regards, Priya Patel. Ask Priya, Sharma, and Patel.';
    const result = maskText(raw);

    expect(result.tokenMap['[[PERSON_1]]']).toBe('Priya Sharma');
    expect(result.tokenMap['[[PERSON_2]]']).toBe('Priya Patel');
    expect(result.tokenMap['[[PERSON_3]]']).toBe('Priya');
    expect(result.maskedText).toBe(
      'I am [[PERSON_1]]. Regards, [[PERSON_2]]. Ask [[PERSON_3]], [[PERSON_1]], and [[PERSON_2]].',
    );
    expect(restoreText(result.maskedText, result.tokenMap)).toBe(raw);
  });

  it('continues the request token map into a client reply with same person same token and new person new number', () => {
    const request = 'I am Priya Sharma. Call me at 9876543210.';
    const reqMask = mask(request);

    const reply = 'Priya confirmed. Call Rohit Verma on 9988776655.';
    const repMask = mask(reply, false, [], reqMask.tokenMap);

    expect(repMask.maskedText).toBe('[[PERSON_1]] confirmed. Call [[PERSON_2]] on [[PHONE_2]].');
    expect(repMask.tokenMap['[[PERSON_1]]']).toBe('Priya Sharma');
    expect(repMask.tokenMap['[[PERSON_2]]']).toBe('Rohit Verma');
    expect(repMask.tokenMap['[[PHONE_1]]']).toBe('9876543210');
    expect(repMask.tokenMap['[[PHONE_2]]']).toBe('9988776655');
    expect(restore(reqMask.maskedText, repMask.tokenMap)).toBe(request);
    expect(restore(repMask.maskedText, repMask.tokenMap)).toBe(reply);
  });

  it('masks repeated company names ignoring case and whole-word boundaries', () => {
    const raw = 'Acme Solutions hired ACME SOLUTIONS, but AcmeSolutions stays visible.';
    const result = maskText(raw);

    expect(restoreText(result.maskedText, result.tokenMap)).toBe(raw);
    expect(result.maskedText).not.toContain('Acme Solutions');
    expect(result.maskedText).not.toContain('ACME SOLUTIONS');
    expect(result.maskedText).toContain('AcmeSolutions');
  });

  it('detects a person introduced with a curly apostrophe', () => {
    const raw = 'I’m Aryan Mehta.';
    const result = maskText(raw);

    expect(result.maskedText).toContain('[[PERSON_1]]');
    expect(restoreText(result.maskedText, result.tokenMap)).toBe(raw);
  });

  it('suggests masking street addresses', () => {
    const raw = 'Send the package to 12 MG Road, Ahmedabad.';
    const result = maskText(raw);

    expect(result.maskedText).toContain('[[ADDRESS_1]]');
    expect(restoreText(result.maskedText, result.tokenMap)).toBe(raw);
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

  it('does not mask "flat design", "building a website", or "house plot" as addresses', () => {
    const raw = 'We want a flat design for building a website about a house plot.';
    const result = maskText(raw);

    expect(result.maskedText).toBe(raw);
    expect(result.tokenMap).toEqual({});

    const realAddress = 'Deliver to Flat 4B, Sunrise Apartments, Pune.';
    const maskedReal = maskText(realAddress);
    expect(maskedReal.maskedText).toContain('[[ADDRESS_1]]');
    expect(restoreText(maskedReal.maskedText, maskedReal.tokenMap)).toBe(realAddress);
  });

  it('does not mask "Now" in "Call Now" or other common words as person names', () => {
    const raw = 'Call Now to get started now. Client Portal and Hello World for Dear Team.';
    const result = maskText(raw);

    expect(result.maskedText).toBe(raw);
    expect(result.tokenMap).toEqual({});

    const withRealName = 'Call Rohan Now to discuss now.';
    const maskedName = maskText(withRealName);
    expect(maskedName.maskedText).toBe('Call [[PERSON_1]] Now to discuss now.');
    expect(restoreText(maskedName.maskedText, maskedName.tokenMap)).toBe(withRealName);
  });

  it('never reuses existing token numbers in a reply when the token map is missing', () => {
    const reply = 'Call Rohit Verma on 9123456789.';
    const maskedReply = mask(reply, false, [], {}, ['[[PERSON_1]]', '[[PERSON_2]]', '[[PHONE_1]]']);

    expect(maskedReply.maskedText).toBe('Call [[PERSON_3]] on [[PHONE_2]].');
    expect(maskedReply.tokenMap).toEqual({
      '[[PERSON_3]]': 'Rohit Verma',
      '[[PHONE_2]]': '9123456789',
    });
    expect(maskedReply.tokenMap['[[PERSON_1]]']).toBeUndefined();
    expect(maskedReply.tokenMap['[[PHONE_1]]']).toBeUndefined();
  });
});
