import { describe, expect, it } from 'vitest';
import { buildClientMessage } from './Workspace';
import type { Question } from '../../types';

describe('buildClientMessage', () => {
  it('numbers questions, letters every option, and explains Other and reply syntax', () => {
    const questions: Question[] = [
      {
        id: 'q1',
        fieldId: 'timeline',
        text: 'When do you need it?',
        options: ['Within a week', 'About a month'],
        tier: 'must',
      },
    ];

    const message = buildClientMessage(questions, {});

    expect(message).toContain('1. When do you need it?');
    expect(message).toContain('   a) Within a week');
    expect(message).toContain('   b) About a month');
    expect(message).toContain('   c) Other');
    expect(message).toContain('   d) Not sure');
    expect(message).toContain('Reply like: 1b, 2a.');
    expect(message).toContain('For Other, use 1c: your detail.');
  });
});
