import type {
  AuditItem,
  ExtractResponse,
  MaskResult,
} from '../types';

export const raw =
  'Hi, I run a small cafe. Need a modern website quickly. Menu and gallery needed, keep it simple. Budget is flexible. Call Rohan on 9876543210.';

export const masked =
  'Hi, I run a small cafe. Need a modern website quickly. Menu and gallery needed, keep it simple. Budget is flexible. Call [[PERSON_1]] on [[PHONE_1]].';

export const maskResult: MaskResult = {
  maskedText: masked,
  tokenMap: {
    '[[PERSON_1]]': 'Rohan',
    '[[PHONE_1]]': '9876543210',
  },
  suggestions: [
    { start: 121, end: 126, value: 'Rohan', type: 'PERSON' },
    { start: 130, end: 140, value: '9876543210', type: 'PHONE' },
  ],
};

export const extractResponse: ExtractResponse = {
  projectType: 'website',
  items: [
    {
      id: 'modern-website',
      category: 'deliverable',
      field: 'website',
      text: 'A modern website',
      quote: 'Need a modern website quickly.',
      unclear: false,
    },
    {
      id: 'menu',
      category: 'feature',
      field: 'menu',
      text: 'Menu',
      quote: 'Menu',
      unclear: false,
    },
    {
      id: 'gallery',
      category: 'feature',
      field: 'gallery',
      text: 'Gallery',
      quote: 'gallery',
      unclear: false,
    },
    {
      id: 'simple',
      category: 'constraint',
      field: 'style',
      text: 'Keep the website simple',
      quote: 'keep it simple',
      unclear: false,
    },
    {
      id: 'flexible-budget',
      category: 'constraint',
      field: 'budget',
      text: 'Budget is flexible',
      quote: 'Budget is flexible.',
      unclear: false,
    },
    {
      id: 'timeline',
      category: 'date',
      field: 'timeline',
      text: 'The website is needed quickly',
      quote: 'quickly',
      unclear: true,
    },
  ],
};

export const auditItems: AuditItem[] = [
  {
    id: 'website',
    field: 'website',
    title: 'Website',
    label: 'Confirmed',
    value: 'Modern website',
    quote: 'Need a modern website quickly.',
    source: 'request',
  },
  {
    id: 'menu',
    field: 'menu',
    title: 'Menu',
    label: 'Confirmed',
    value: 'Menu',
    quote: 'Menu',
    source: 'request',
  },
  {
    id: 'gallery',
    field: 'gallery',
    title: 'Gallery',
    label: 'Confirmed',
    value: 'Gallery',
    quote: 'gallery',
    source: 'request',
  },
  {
    id: 'timeline',
    field: 'timeline',
    title: 'Timeline',
    label: 'Unclear',
    value: 'Quickly',
    quote: 'quickly',
    source: 'request',
  },
  {
    id: 'payments',
    field: 'payments',
    title: 'Online payments',
    label: 'Missing',
    source: 'checklist',
  },
];

export const invalidVerifierItem: AuditItem = {
  id: 'invalid-quote',
  field: 'contact',
  title: 'Contact',
  label: 'Confirmed',
  value: 'Contact Rohan by email',
  quote: 'email Rohan at rohan@example.com',
  source: 'request',
};
