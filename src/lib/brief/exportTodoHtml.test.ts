import { describe, expect, it } from 'vitest';
import {
  buildExportFilename,
  buildTodoHtmlDocument,
  escapeHtml,
} from './exportTodoHtml';

describe('exportTodoHtml', () => {
  it('escapes HTML special characters so untrusted text cannot execute as HTML or script', () => {
    const payload = `</script><script>alert("xss")</script><img src=x onerror='alert(1)'>&`;
    const escaped = escapeHtml(payload);

    expect(escaped).not.toContain('<script>');
    expect(escaped).not.toContain('</script>');
    expect(escaped).not.toContain('<img');
    expect(escaped).toContain('&lt;&#x2F;script&gt;');
    expect(escaped).toContain('&quot;xss&quot;');
    expect(escaped).toContain('&#39;alert(1)&#39;');
    expect(escaped).toContain('&amp;');
  });

  it('builds a self-contained mobile-ready HTML file with brown/green theme, persistent checkboxes, deadline, description, and escaped user data', () => {
    const html = buildTodoHtmlDocument({
      title: 'Cafe <script>alert(1)</script>',
      description: 'Site for "Sun Cafe" & bakery <img src=x onerror=alert(2)>',
      deadline: '2026-12-20 <svg onload=alert(3)>',
      tasks: [
        { id: 't1', text: 'Set up pages: <b>Home</b>', done: true },
        { id: 't2', text: 'Call Rohan & </script><script>evil()</script>', done: false },
      ],
      assumedItems: [
        { id: 'a1', title: 'Revisions', value: '2 rounds <script>bad()</script>' },
      ],
      storageId: 'Sun Cafe <script>',
    });

    // Self-contained structure, mobile viewport, and brown/green theme
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('name="viewport" content="width=device-width, initial-scale=1.0"');
    expect(html).toContain('--bg: #F5EFE6;');
    expect(html).toContain('--green: #1F6B45;');
    expect(html).toContain('--brown: #6B4A32;');

    // Interactive persistence script
    expect(html).toContain('window.localStorage.getItem(storageKey)');
    expect(html).toContain('window.localStorage.setItem(storageKey');
    expect(html).toContain('data-task-key="task-1" checked');
    expect(html).toContain('data-task-key="task-2"');

    // Deadline, description, and Assumed listed separately
    expect(html).toContain('2026-12-20');
    expect(html).toContain('Sun Cafe');
    expect(html).toContain('Assumed (listed separately)');

    // No raw script/HTML tags from untrusted input exist anywhere in HTML
    expect(html.match(/<script>/g)?.length ?? 0).toBe(1);
    expect(html.match(/<\/script>/g)?.length ?? 0).toBe(1);
    expect(html).not.toContain('<script>alert(1)');
    expect(html).not.toContain('<script>evil()');
    expect(html).not.toContain('<img ');
    expect(html).not.toContain('<svg ');
    expect(html).not.toContain('<b>Home</b>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;&#x2F;script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(2)&gt;');
    expect(html).toContain('&lt;svg onload=alert(3)&gt;');
  });

  it('builds clean filenames for download', () => {
    expect(buildExportFilename('Cafe Website for Rohan!')).toBe('cafe-website-for-rohan-todo.html');
    expect(buildExportFilename('***')).toBe('briefready-todo.html');
  });
});
