import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { extract } from '../../../lib/api';
import { runPipeline } from '../../../lib/logic/pipeline';
import { matchVague } from '../../../lib/logic/vagueWords';
import { mask, restore } from '../privacyAdapter';
import { isGazetteerLoaded, loadGazetteer, maskText, restoreText } from './index.js';
import {
  AMBIGUOUS_NAMES,
  COMMON_NON_NAME_WORDS,
  HINGLISH_STOP_WORDS,
} from './patterns.js';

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

describe('Hinglish & Devanagari masking (Stage 2)', () => {
  it('handles Unicode-safe word boundaries around Devanagari text and vague words', () => {
    const withDevanagariAfter = maskText('mera naam rohan से बात करो');
    expect(withDevanagariAfter.maskedText).toBe('mera naam [[PERSON_1]] से बात करो');
    expect(withDevanagariAfter.tokenMap['[[PERSON_1]]']).toBe('rohan');

    const devanagariWithCue = maskText('नमस्ते रोहन जी, कृपया रोहन। से पूछो');
    expect(devanagariWithCue.maskedText).toBe('नमस्ते [[PERSON_1]] जी, कृपया [[PERSON_1]]। से पूछो');
    expect(devanagariWithCue.tokenMap['[[PERSON_1]]']).toBe('रोहन');
    expect(restoreText(devanagariWithCue.maskedText, devanagariWithCue.tokenMap)).toBe(
      'नमस्ते रोहन जी, कृपया रोहन। से पूछो',
    );

    const attachedCompound = maskText('रोहन जी, पर रोहनने नहीं देखा');
    expect(attachedCompound.maskedText).toBe('[[PERSON_1]] जी, पर रोहनने नहीं देखा');

    expect(matchVague('वेबसाइट simple चाहिए')?.id).toBe('simple');
    expect(matchVague('logo modern होना चाहिए')?.id).toBe('modern');
    expect(matchVague('काम quickly करना है')?.id).toBe('quick');
    expect(matchVague('वेबसाइटsimple चाहिए')).toBeUndefined();
    expect(matchVague('supermodern design')).toBeUndefined();
  });

  it('masks Indian phone formats including Devanagari digits and preserves original digits for display', () => {
    const raw = 'Call +91 98765 43210, 98765-43210, ९८७६५४३२१०, या +९१ ९८७६५-४३२१० पे कॉल करो';
    const result = maskText(raw);

    expect(result.maskedText).toBe(
      'Call [[PHONE_1]], [[PHONE_2]], [[PHONE_3]], या [[PHONE_4]] पे कॉल करो',
    );
    expect(result.tokenMap['[[PHONE_3]]']).toBe('९८७६५४३२१०');
    expect(result.tokenMap['[[PHONE_4]]']).toBe('+९१ ९८७६५-४३२१०');
    expect(restoreText(result.maskedText, result.tokenMap)).toBe(raw);
  });

  it('detects every before, after, and action-target cue case-insensitively including all-lowercase and stops at stop words', () => {
    const cases = [
      ['bhai mera naam rohit hai, website chahiye', 'bhai mera naam [[PERSON_1]] hai, website chahiye', 'rohit'],
      ['my name is rohit sharma, i need a logo', 'my name is [[PERSON_1]], i need a logo', 'rohit sharma'],
      ['main rohit bol raha hu', 'main [[PERSON_1]] bol raha hu', 'rohit'],
      ['ye rohit ka number hai', 'ye [[PERSON_1]] ka number hai', 'rohit'],
      ['this is rohit from mumbai', 'this is [[PERSON_1]] from mumbai', 'rohit'],
      ['thanks, rohit sharma', 'thanks, [[PERSON_1]]', 'rohit sharma'],
      ['regards\nrohit verma', 'regards\n[[PERSON_1]]', 'rohit verma'],
      ['मेरा नाम रोहन है', 'मेरा नाम [[PERSON_1]] है', 'रोहन'],
      ['मैं रोहन बोल रहा हूँ', 'मैं [[PERSON_1]] बोल रहा हूँ', 'रोहन'],
      ['rohit ji please check', '[[PERSON_1]] ji please check', 'rohit'],
      ['rohit bhaiya se baat hui', '[[PERSON_1]] bhaiya se baat hui', 'rohit'],
      ['rohit bhai ko bhejo', '[[PERSON_1]] bhai ko bhejo', 'rohit'],
      ['priya didi ko dikhao', '[[PERSON_1]] didi ko dikhao', 'priya'],
      ['amit sir se puchho', '[[PERSON_1]] sir se puchho', 'amit'],
      ['neha madam ne bola', '[[PERSON_1]] madam ne bola', 'neha'],
      ['neha mam ne kaha', '[[PERSON_1]] mam ne kaha', 'neha'],
      ['verma sahab aayenge', '[[PERSON_1]] sahab aayenge', 'verma'],
      ['रोहित जी को भेजो', '[[PERSON_1]] जी को भेजो', 'रोहित'],
      ['रोहित भैया ने कहा', '[[PERSON_1]] भैया ने कहा', 'रोहित'],
      ['शर्मा सर से पूछो', '[[PERSON_1]] सर से पूछो', 'शर्मा'],
      ['नेहा मैडम को दो', '[[PERSON_1]] मैडम को दो', 'नेहा'],
      ['rohit se baat karo aaj', '[[PERSON_1]] se baat karo aaj', 'rohit'],
      ['rohit ko bol dena kal', '[[PERSON_1]] ko bol dena kal', 'rohit'],
      ['rohit ko call karna shaam ko', '[[PERSON_1]] ko call karna shaam ko', 'rohit'],
      ['rohit se puchh lo pehle', '[[PERSON_1]] se puchh lo pehle', 'rohit'],
      ['रोहित से बात करो आज', '[[PERSON_1]] से बात करो आज', 'रोहित'],
      ['रोहित को बता देना कल', '[[PERSON_1]] को बता देना कल', 'रोहित'],
    ];

    for (const [input, expectedMasked, expectedName] of cases) {
      const result = maskText(input);
      expect(result.maskedText).toBe(expectedMasked);
      expect(result.tokenMap['[[PERSON_1]]']).toBe(expectedName);
      expect(restoreText(result.maskedText, result.tokenMap)).toBe(input);
    }

    // Common English sentences remain untouched
    const englishNeutral = 'Dear Sir, yes sir we need main features and a clean website.';
    expect(maskText(englishNeutral).maskedText).toBe(englishNeutral);
  });

  it('keeps "Rahul Sharma" as one [[PERSON_1]] token rather than "[[PERSON_1]] Sharma"', () => {
    const raw = 'mera naam rahul sharma hai, Rahul ko call karna.';
    const result = maskText(raw);

    expect(result.maskedText).toBe('mera naam [[PERSON_1]] hai, [[PERSON_1]] ko call karna.');
    expect(result.maskedText).not.toContain('[[PERSON_1]] Sharma');
    expect(result.maskedText).not.toContain('[[PERSON_1]] sharma');
    expect(result.tokenMap['[[PERSON_1]]']).toBe('rahul sharma');
    expect(restoreText(result.maskedText, result.tokenMap)).toBe(raw);
  });

  it('lazy-loads starter gazetteer cleanly with no overlap against ambiguous/stop words and masks lowercase gazetteer hits', async () => {
    const list = JSON.parse(
      readFileSync('src/features/dhruv/privacy/indianNames.json', 'utf8'),
    );
    expect(Array.isArray(list)).toBe(true);
    expect(list.length).toBeGreaterThanOrEqual(1000);
    expect(list.length).toBeLessThanOrEqual(2000);

    const stopAndAmbiguous = new Set(
      [...AMBIGUOUS_NAMES, ...HINGLISH_STOP_WORDS, ...COMMON_NON_NAME_WORDS].map((w) =>
        w.normalize('NFC').toLowerCase(),
      ),
    );
    for (const entry of list) {
      expect(typeof entry).toBe('string');
      expect(stopAndAmbiguous.has(entry.normalize('NFC').toLowerCase())).toBe(false);
    }

    await loadGazetteer();
    expect(isGazetteerLoaded()).toBe(true);

    const res = maskText('please send details to deepika and प्रिया today');
    expect(res.maskedText).toBe('please send details to [[PERSON_1]] and [[PERSON_2]] today');
    expect(restoreText(res.maskedText, res.tokenMap)).toBe(
      'please send details to deepika and प्रिया today',
    );
  });

  it('leaves lowercase ambiguous words visible as suggestions unless supported by a cue or capitalised mid-sentence', async () => {
    await loadGazetteer();

    const withoutCue = mask('sagar aur kamal design chahiye, sunny day pe anand aayega, ravi ko nahi');
    // Note: "ravi ko ..." does not match our action cue ("ko bol dena"/"ko call karna"), so lowercase ravi stays ambiguous too
    expect(withoutCue.maskedText).toContain('sagar');
    expect(withoutCue.maskedText).toContain('kamal');
    expect(withoutCue.maskedText).toContain('sunny');
    expect(withoutCue.maskedText).toContain('anand');
    expect(withoutCue.maskedText).toContain('ravi');
    expect(withoutCue.ambiguousSuggestions?.map((s) => s.value)).toEqual([
      'sagar',
      'kamal',
      'sunny',
      'anand',
      'ravi',
    ]);

    const withCue = mask('sagar ji ko bhejna aur kamal se baat karo');
    expect(withCue.maskedText).toBe('[[PERSON_1]] ji ko bhejna aur [[PERSON_2]] se baat karo');
    expect(withCue.ambiguousSuggestions).toEqual([]);

    const midSentenceCap = mask('we met Sundar and Anand yesterday');
    expect(midSentenceCap.maskedText).toBe('we met [[PERSON_1]] and [[PERSON_2]] yesterday');
    expect(midSentenceCap.ambiguousSuggestions).toEqual([]);
  });

  it('propagates Hinglish and Devanagari names case-insensitively and across client replies', () => {
    const req = 'mera naam rohit hai. Rohit ka number 9876543210 hai aur ROHIT ko bhejo.';
    const reqMask = mask(req);
    expect(reqMask.maskedText).toBe(
      'mera naam [[PERSON_1]] hai. [[PERSON_1]] ka number [[PHONE_1]] hai aur [[PERSON_1]] ko bhejo.',
    );

    const reply = 'ok rohit ne confirm kiya, ab priya sharma se puchh lo. Priya ready hai.';
    const repMask = mask(reply, false, [], reqMask.tokenMap);
    expect(repMask.maskedText).toBe(
      'ok [[PERSON_1]] ne confirm kiya, ab [[PERSON_2]] se puchh lo. [[PERSON_2]] ready hai.',
    );
    expect(restore(reqMask.maskedText, repMask.tokenMap)).toBe(req);
    expect(restore(repMask.maskedText, repMask.tokenMap)).toBe(reply);
  });

  it('keeps amounts off by default and masks ₹, Rs, rupees, rupaye, hazaar, lakh, and k notation when enabled', () => {
    const raw = 'Budget ₹50,000 ya Rs 25000, max 10 hazaar rupaye, 5000 rupees, 2 lakh, 15k, ५० हजार, 3 revisions.';
    const offByDefault = mask(raw, false);
    expect(offByDefault.maskedText).toBe(raw);

    const enabled = mask(raw, true);
    expect(enabled.maskedText).toBe(
      'Budget [[AMOUNT_1]] ya [[AMOUNT_2]], max [[AMOUNT_3]], [[AMOUNT_4]], [[AMOUNT_5]], [[AMOUNT_6]], [[AMOUNT_7]], 3 revisions.',
    );
    expect(restore(enabled.maskedText, enabled.tokenMap)).toBe(raw);
  });

  it('never crashes on empty text, emoji-only text, or a 5,000 character Devanagari message', () => {
    expect(mask('').maskedText).toBe('');
    expect(mask('').ambiguousSuggestions).toEqual([]);

    const emojis = '🙏🙏🙏🎉🔥💻';
    expect(mask(emojis).maskedText).toBe(emojis);

    const longDevanagari = 'क'.repeat(5000);
    const longResult = mask(longDevanagari);
    expect(longResult.maskedText).toBe(longDevanagari);
    expect(longResult.tokenMap).toEqual({});
  });

  it('records tokenReasons for cues, gazetteer hits, patterns, and supports disabling cues/gazetteer', async () => {
    await loadGazetteer();
    const res = maskText('mera naam rohit hai, arjun ka number 9876543210 hai. हैलो सर!');
    expect(res.maskedText).toBe(
      'mera naam [[PERSON_1]] hai, [[PERSON_2]] ka number [[PHONE_1]] hai. हैलो सर!',
    );
    expect(res.tokenReasons['[[PERSON_1]]']).toBe('matched cue: mera naam');
    expect(res.tokenReasons['[[PERSON_2]]']).toBe('common name list');
    expect(res.tokenReasons['[[PHONE_1]]']).toBe('phone pattern');

    const rulesOnly = maskText('mera naam rohit hai, arjun ka number 9876543210 hai.', {
      enableCues: false,
      enableGazetteer: false,
    });
    expect(rulesOnly.maskedText).toBe('mera naam rohit hai, arjun ka number [[PHONE_1]] hai.');
  });
});

