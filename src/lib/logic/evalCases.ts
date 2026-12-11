import type { ExtractResponse, Label } from '../../types';
import { masked as cafeMasked } from '../../fixtures/cafe';

export interface EvalCase {
  name: string;
  masked: string;
  response: ExtractResponse;
  expectFailed: string[];
  expectLabels: Record<string, Label>;
}

// Intentionally include some items with bad quotes to exercise the verifier
const cafeResponseWithBadQuotes: ExtractResponse = {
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
    {
      id: 'bad-quote-1',
      category: 'feature',
      field: 'other',
      text: 'Email contact needed',
      quote: 'email me at contact@example.com',
      unclear: false,
    },
    {
      id: 'bad-token',
      category: 'feature',
      field: 'contact',
      text: 'Phone support via [[PHONE_999]]',
      quote: 'call [[PHONE_999]]',
      unclear: false,
    },
  ],
};

export const EVAL_CASES: EvalCase[] = [
  {
    name: 'Cafe website',
    masked: cafeMasked,
    response: cafeResponseWithBadQuotes,
    expectFailed: ['bad-quote-1', 'bad-token'],
    expectLabels: {
      'modern-website': 'Unclear',
      'menu': 'Confirmed',
      'gallery': 'Confirmed',
      'simple': 'Unclear',
      'flexible-budget': 'Unclear',
      'timeline': 'Unclear',
      'bad-quote-1': 'Unclear',
      'bad-token': 'Unclear',
      'pages': 'Missing',
      'content': 'Missing',
      'hosting': 'Missing',
      'contact': 'Missing',
      'payments': 'Missing',
    },
  },
];
