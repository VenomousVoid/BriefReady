import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import AnswerPage from './AnswerPage';

describe('AnswerPage', () => {
  it('renders without freelancer navigation, avatar, or login UI', () => {
    const markup = renderToStaticMarkup(createElement(AnswerPage));

    expect(markup).toContain('<div class="answer-brand">BriefReady</div>');
    expect(markup).not.toMatch(/<a[^>]*>BriefReady<\/a>/);
    expect(markup).not.toContain('Dashboard');
    expect(markup.toLowerCase()).not.toContain('avatar');
    expect(markup.toLowerCase()).not.toContain('login');
    expect(markup.toLowerCase()).not.toContain('log in');
  });
});
