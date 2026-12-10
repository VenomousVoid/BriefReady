import type { Checklists, Field } from './logicTypes';
import { STYLE_OPTIONS, TIMELINE_OPTIONS, BUDGET_OPTIONS } from './vagueWords';

// Reusable fields
const CONTENT_FIELD: Field = {
  id: 'content',
  title: 'Text and images',
  ask: 'Who provides the text and images?',
  options: ['I will provide them', 'You create them', 'A mix of both'],
  price: 1,
  time: 1,
  assume: 'Client provides all text and photos',
};

const REVISIONS_FIELD: Field = {
  id: 'revisions',
  title: 'Revisions',
  ask: 'How many rounds of changes are included?',
  options: ['1 round', '2 rounds', '3 rounds'],
  price: 2,
  time: 1,
  assume: '2 rounds of changes included',
};

const STYLE_FIELD: Field = {
  id: 'style',
  title: 'Style',
  ask: 'What style do you prefer?',
  options: STYLE_OPTIONS,
  price: 1,
  time: 1,
};

const TIMELINE_FIELD: Field = {
  id: 'timeline',
  title: 'Timeline',
  ask: 'When do you need this?',
  options: TIMELINE_OPTIONS,
  price: 1,
  time: 2,
};

const BUDGET_FIELD: Field = {
  id: 'budget',
  title: 'Budget',
  ask: 'What is your budget?',
  options: BUDGET_OPTIONS,
  price: 2,
  time: 0,
};

// shortcut: no dependency links between fields, add after when ranking needs it.
export const CHECKLISTS: Checklists = {
  website: [
    {
      id: 'pages',
      title: 'Pages',
      ask: 'How many pages do you need?',
      options: ['1 page', '3-5 pages', '6 or more'],
      price: 2,
      time: 1,
    },
    CONTENT_FIELD,
    {
      id: 'hosting',
      title: 'Domain and hosting',
      ask: 'Do you need help with domain and hosting?',
      options: ['Both', 'Domain only', 'Neither'],
      price: 1,
      time: 0,
    },
    {
      id: 'contact',
      title: 'Contact or booking',
      ask: 'How should people contact you?',
      options: ['Contact form', 'Phone or WhatsApp', 'Online booking'],
      price: 1,
      time: 0,
    },
    {
      id: 'payments',
      title: 'Online payments',
      ask: 'Do you need to accept payments online?',
      options: ['No', 'Yes, a few products', 'Yes, a full shop'],
      price: 2,
      time: 2,
      assume: 'No online payments',
    },
    STYLE_FIELD,
    TIMELINE_FIELD,
    BUDGET_FIELD,
  ],

  app: [
    {
      id: 'platform',
      title: 'Platform',
      ask: 'Which platforms do you need?',
      options: ['Android', 'iPhone', 'Both', 'Web only'],
      price: 2,
      time: 2,
    },
    {
      id: 'login',
      title: 'User accounts',
      ask: 'Do users need to log in?',
      options: ['No', 'Email and password', 'Google sign-in'],
      price: 1,
      time: 1,
      assume: 'No user accounts',
    },
    {
      id: 'payments',
      title: 'Online payments',
      ask: 'Do you need to accept payments?',
      options: ['No', 'Yes, one-time', 'Yes, subscriptions'],
      price: 2,
      time: 2,
      assume: 'No online payments',
    },
    {
      id: 'admin',
      title: 'Content updates',
      ask: 'Who updates the content?',
      options: ['I do, from an admin page', 'You do', 'It never changes'],
      price: 1,
      time: 1,
    },
    STYLE_FIELD,
    TIMELINE_FIELD,
    BUDGET_FIELD,
  ],

  logo: [
    {
      id: 'usage',
      title: 'Where it is used',
      ask: 'Where will the logo be used?',
      options: ['Online only', 'Print too', 'Signs or products'],
      price: 1,
      time: 0,
    },
    {
      id: 'concepts',
      title: 'Concepts',
      ask: 'How many design concepts do you want to see?',
      options: ['1', '2-3', '4 or more'],
      price: 2,
      time: 1,
    },
    {
      id: 'files',
      title: 'File formats',
      ask: 'Which file formats do you need?',
      options: ['PNG only', 'PNG and PDF', 'Editable source files too'],
      price: 1,
      time: 0,
      assume: 'PNG and PDF',
    },
    REVISIONS_FIELD,
    STYLE_FIELD,
    TIMELINE_FIELD,
    BUDGET_FIELD,
  ],

  generic: [
    {
      id: 'deliverables',
      title: 'What is delivered',
      ask: 'What will be delivered?',
      options: ['One finished item', 'A few items', 'Ongoing work'],
      price: 2,
      time: 2,
    },
    CONTENT_FIELD,
    REVISIONS_FIELD,
    TIMELINE_FIELD,
    BUDGET_FIELD,
  ],
};
