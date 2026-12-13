import { describe, expect, it } from 'vitest';
import { mask } from '../../features/dhruv/privacyAdapter';
import { buildBriefSavePayload, findMissingTokens } from './briefPayload';
import type { AuditItem, ExtractResponse, Question } from '../../types';

describe('buildBriefSavePayload', () => {
  it('saves only masked data, re-masks free text (Other answers, notes, edits), and omits raw message, raw reply, and tokenMap', () => {
    const rawText =
      'Hi, I am Priya Sharma from Sunrise Cafe. Call me on 9876543210 or email priya@sunrisecafe.in. Need a website.';
    const initialMask = mask(rawText, false, ['Sunrise Cafe']);
    const rawReply = 'Call Rohit Verma on 9988776655.';
    const replyMask = mask(rawReply, false, [], initialMask.tokenMap);

    const extractResponse: ExtractResponse = {
      projectType: 'website',
      items: [
        {
          id: 'website',
          category: 'deliverable',
          field: 'website',
          text: 'Cafe website for [[COMPANY_1]]',
          quote: 'Need a website',
          unclear: false,
        },
        {
          id: 'contact',
          category: 'constraint',
          field: 'contact',
          text: 'Call [[PERSON_1]] on [[PHONE_1]]',
          quote: 'Call me on [[PHONE_1]]',
          unclear: false,
        },
      ],
    };

    const auditItems: AuditItem[] = [
      {
        id: 'website',
        field: 'website',
        title: 'Website',
        label: 'Confirmed',
        value: 'Website for Sunrise Cafe',
        quote: 'Need a website',
        source: 'request',
      },
      {
        id: 'manual-note-1',
        field: 'manual-note-1',
        title: 'Manual note 1',
        label: 'Unclear',
        value: 'Priya will review with priya@sunrisecafe.in',
        source: 'user',
      },
      {
        id: 'budget',
        field: 'budget',
        title: 'Budget',
        label: 'Missing',
        source: 'checklist',
      },
      {
        id: 'hosting',
        field: 'hosting',
        title: 'Hosting',
        label: 'Assumed',
        value: 'Client arranges hosting',
        previousLabel: 'Unclear',
        previousValue: 'Ask Priya Sharma at 9876543210',
        previousSource: 'request',
        source: 'user',
      },
    ];

    const questions: Question[] = [
      {
        id: 'q-budget',
        fieldId: 'budget',
        text: 'What is your budget?',
        options: ['Under ₹50,000', '₹50,000 - ₹1,00,000'],
        tier: 'must',
      },
    ];

    const { payload, tokenMap } = buildBriefSavePayload({
      rawText,
      maskedReplies: [replyMask.maskedText],
      extractResponse,
      auditItems,
      questions,
      agreedItems: auditItems,
      scopeChanges: [
        {
          kind: 'new',
          field: 'other',
          title: 'Ask Rohit Verma on 9988776655',
          quote: 'Call Rohit Verma on 9988776655',
        },
      ],
      itemChanges: {},
      draftAnswers: {
        'q-budget': 'Other: Check with Priya Sharma or email finance@sunrisecafe.in',
      },
      otherDrafts: {
        'q-budget': 'Check with Priya Sharma or email finance@sunrisecafe.in',
      },
      manualNotes: 'Call Priya on 9876543210 or 9111222333 before Friday.',
      manualFallback: false,
      maskAmounts: false,
      customValues: ['Sunrise Cafe'],
      tokenMap: replyMask.tokenMap,
      todoTasks: [
        {
          id: 'todo-website-1',
          sourceItemId: 'website',
          text: 'Call Priya Sharma at Sunrise Cafe on 9876543210',
          done: true,
        },
        {
          id: 'todo-custom-2',
          text: 'Send invoice to billing@sunrisecafe.in',
          done: false,
        },
      ],
      dismissedTodoSourceIds: ['pages'],
    });

    const serialized = JSON.stringify(payload);

    // No raw values anywhere in the save payload
    for (const secret of [
      'Priya Sharma',
      'Priya',
      'Sunrise Cafe',
      '9876543210',
      'priya@sunrisecafe.in',
      'Rohit Verma',
      '9988776655',
      'finance@sunrisecafe.in',
      'billing@sunrisecafe.in',
      '9111222333',
    ]) {
      expect(serialized).not.toContain(secret);
    }

    // Never ships tokenMap, rawText, or rawReply keys
    expect(serialized).not.toContain('tokenMap');
    expect('rawText' in payload).toBe(false);
    expect('raw_request' in payload).toBe(false);
    expect('raw_reply' in payload).toBe(false);

    // Re-masked values keep consistent tokens
    expect(payload.masked_request).toContain('[[PERSON_1]]');
    expect(payload.masked_request).toContain('[[PHONE_1]]');
    expect(payload.masked_request).toContain('[[EMAIL_1]]');
    expect(payload.masked_request).toContain('[[CUSTOM_1]]');
    expect(payload.masked_replies[0]).toBe('Call [[PERSON_2]] on [[PHONE_2]].');
    expect(payload.other_drafts['q-budget']).toContain('[[PERSON_1]]');
    expect(payload.other_drafts['q-budget']).toContain('[[EMAIL_2]]');
    expect(payload.draft_answers['q-budget']).toContain('Other: Check with [[PERSON_1]]');
    expect(payload.manual_notes).toContain('[[PERSON_1]]');
    expect(payload.manual_notes).toContain('[[PHONE_1]]');
    expect(payload.manual_notes).toContain('[[PHONE_3]]');

    // TODO edits are persisted re-masked along with dismissed source ids
    expect(payload.todo_tasks).toEqual([
      {
        id: 'todo-website-1',
        sourceItemId: 'website',
        text: 'Call [[PERSON_1]] at [[CUSTOM_1]] on [[PHONE_1]]',
        done: true,
      },
      {
        id: 'todo-custom-2',
        text: 'Send invoice to [[EMAIL_3]]',
        done: false,
      },
    ]);
    expect(payload.dismissed_todo_source_ids).toEqual(['pages']);

    // Newly discovered tokens in free text are returned for local browser storage
    expect(tokenMap['[[EMAIL_2]]']).toBe('finance@sunrisecafe.in');
    expect(tokenMap['[[EMAIL_3]]']).toBe('billing@sunrisecafe.in');
    expect(tokenMap['[[PHONE_3]]']).toBe('9111222333');
  });

  it('detects missing tokens when local tokenMap does not have placeholders from a saved brief', () => {
    const missing = findMissingTokens(
      {
        masked_request: 'Hi [[PERSON_1]], call [[PHONE_1]] or [[PHONE_2]]',
        audit_items: [{ id: '1', field: 'contact', title: 'Contact', label: 'Confirmed', value: '[[PHONE_2]]' }],
      },
      { '[[PHONE_2]]': '9123456789' },
    );

    expect(missing).toEqual(['[[PERSON_1]]', '[[PHONE_1]]']);
  });
});
