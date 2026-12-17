import type { AnswerSubmission, BriefVersion } from '../types/contracts';

export const validBriefVersionFixture: BriefVersion = {
  id: 'version-1',
  briefId: 'brief-1',
  versionNumber: 1,
  createdAt: '2026-12-17T14:30:00Z',
  trigger: 'initial',
  items: [{
    id: 'item-1',
    category: 'feature',
    label: 'Confirmed',
    text: 'Build a responsive website',
    quote: 'responsive website',
    origin: 'initial',
  }],
  agreed: false,
};

export const validAnswerSubmissionFixture: AnswerSubmission = {
  answers: [
    { questionId: 'q-timeline', optionId: 'week' },
    { questionId: 'q-style', otherText: 'Warm and editorial' },
    { questionId: 'q-budget', notSure: true },
  ],
  submittedAt: '2026-12-17T14:30:00Z',
};
