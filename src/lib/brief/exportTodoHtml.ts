import type { AssumedSummaryItem, TodoTask } from './buildPlan';
import { isMostlyDevanagari } from '../logic/languageDetect';

export interface ExportTodoHtmlInput {
  title: string;
  description: string;
  deadline: string;
  tasks: TodoTask[];
  assumedItems: AssumedSummaryItem[];
  storageId?: string;
}

const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
  '/': '&#x2F;',
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"'/]/g, (char) => HTML_ESCAPE_MAP[char] ?? char);
}

function sanitizeStorageId(raw: string): string {
  const cleaned = raw.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  return cleaned || 'briefready-todo';
}

function sanitizeTaskKey(index: number): string {
  return `task-${index + 1}`;
}

export function buildExportFilename(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${slug || 'briefready'}-todo.html`;
}

function langAttr(text: string): string {
  return isMostlyDevanagari(text) ? ' lang="hi"' : '';
}

export function buildTodoHtmlDocument(input: ExportTodoHtmlInput): string {
  const rawTitle = input.title.trim() || 'Project TODO';
  const rawDescription = input.description.trim() || 'No project description.';
  const rawDeadline = input.deadline.trim() || 'Not specified';
  const safeTitle = escapeHtml(rawTitle);
  const safeDescription = escapeHtml(rawDescription);
  const safeDeadline = escapeHtml(rawDeadline);
  const safeStorageKey = sanitizeStorageId(input.storageId ?? input.title);

  const taskItemsHtml = input.tasks.length > 0
    ? input.tasks
        .map((task, index) => {
          const taskKey = sanitizeTaskKey(index);
          const safeText = escapeHtml(task.text);
          const checkedAttr = task.done ? ' checked' : '';
          return [
            `        <li class="todo-item${task.done ? ' is-done' : ''}" data-item-row>`,
            `          <label class="todo-label">`,
            `            <input class="todo-checkbox" type="checkbox" data-task-key="${taskKey}"${checkedAttr} />`,
            `            <span class="todo-text"${langAttr(task.text)}>${safeText}</span>`,
            `          </label>`,
            `        </li>`,
          ].join('\n');
        })
        .join('\n')
    : '        <li class="empty-note">No tasks in this list.</li>';

  const assumedHtml = input.assumedItems.length > 0
    ? [
        '      <section class="card" aria-labelledby="assumed-heading">',
        '        <h2 id="assumed-heading" class="section-title">Assumed (listed separately)</h2>',
        '        <ul class="assumed-list">',
        ...input.assumedItems.map(
          (item) =>
            `          <li${langAttr(`${item.title} ${item.value}`)}><strong>Assumed:</strong> ${escapeHtml(item.title)} — ${escapeHtml(item.value)}</li>`,
        ),
        '        </ul>',
        '      </section>',
      ].join('\n')
    : '';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle} — BriefReady TODO</title>
    <style>
      :root {
        --bg: #F5EFE6;
        --surface: #FFFDF9;
        --muted: #EFE7DA;
        --border: #D9CBB8;
        --text: #2F2118;
        --brown: #6B4A32;
        --green: #1F6B45;
        --green-tint: #E9F3ED;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        padding: 1.25rem;
        background: var(--bg);
        color: var(--text);
        font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans Devanagari', 'Kohinoor Devanagari', Mangal, sans-serif;
        font-size: 16px;
        line-height: 1.55;
      }
      .container {
        max-width: 780px;
        margin: 0 auto;
        display: grid;
        gap: 1rem;
      }
      .topbar {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 0.5rem;
        padding-bottom: 0.5rem;
        border-bottom: 1px solid var(--border);
      }
      .brand {
        color: var(--green);
        font-weight: 700;
        font-size: 1.125rem;
      }
      .meta {
        color: var(--brown);
        font-size: 0.9375rem;
      }
      .page-title {
        margin: 0;
        font-size: 1.5rem;
        line-height: 1.25;
      }
      .card {
        background: var(--surface);
        border: 1px solid var(--border);
        border-radius: 10px;
        padding: 1.1rem;
      }
      .section-title {
        margin: 0 0 0.5rem;
        font-size: 1.0625rem;
        font-weight: 700;
      }
      .deadline-value {
        margin: 0;
        font-weight: 600;
        color: var(--green);
      }
      .description {
        margin: 0;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
      }
      .todo-header {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 0.5rem;
        margin-bottom: 0.75rem;
      }
      .todo-progress {
        color: var(--brown);
        font-size: 0.9375rem;
        font-variant-numeric: tabular-nums;
      }
      .todo-list {
        list-style: none;
        margin: 0;
        padding: 0;
        display: grid;
        gap: 0.5rem;
      }
      .todo-item {
        border: 1px solid var(--border);
        border-radius: 8px;
        background: var(--surface);
      }
      .todo-item.is-done {
        background: var(--green-tint);
        border-color: var(--green);
      }
      .todo-label {
        min-height: 44px;
        padding: 0.65rem 0.75rem;
        display: flex;
        align-items: flex-start;
        gap: 0.65rem;
        cursor: pointer;
      }
      .todo-checkbox {
        width: 1.2rem;
        height: 1.2rem;
        margin-top: 0.15rem;
        flex-shrink: 0;
        accent-color: var(--green);
      }
      .todo-text {
        overflow-wrap: anywhere;
      }
      .todo-item.is-done .todo-text {
        text-decoration: line-through;
        color: var(--brown);
      }
      .assumed-list {
        margin: 0;
        padding-left: 1.25rem;
        display: grid;
        gap: 0.4rem;
      }
      .empty-note {
        color: var(--brown);
      }
      @media (max-width: 600px) {
        body { padding: 0.85rem; }
        .card { padding: 0.95rem; }
      }
    </style>
  </head>
  <body>
    <main class="container" data-storage-id="${safeStorageKey}">
      <header class="topbar">
        <span class="brand">BriefReady</span>
        <span class="meta">Offline project TODO</span>
      </header>

      <h1 class="page-title"${langAttr(rawTitle)}>${safeTitle}</h1>

      <section class="card" aria-labelledby="deadline-heading">
        <h2 id="deadline-heading" class="section-title">Deadline</h2>
        <p class="deadline-value"${langAttr(rawDeadline)}>${safeDeadline}</p>
      </section>

      <section class="card" aria-labelledby="desc-heading">
        <h2 id="desc-heading" class="section-title">Project description</h2>
        <p class="description"${langAttr(rawDescription)}>${safeDescription}</p>
      </section>

      <section class="card" aria-labelledby="todo-heading">
        <div class="todo-header">
          <h2 id="todo-heading" class="section-title">TODO</h2>
          <span class="todo-progress" id="todo-progress">0 of 0 completed</span>
        </div>
        <ul class="todo-list">
${taskItemsHtml}
        </ul>
      </section>

${assumedHtml}
    </main>

    <script>
      (function () {
        var container = document.querySelector('[data-storage-id]');
        if (!container) return;
        var storageKey = 'briefready:offline-todo:' + container.getAttribute('data-storage-id');
        var checkboxes = Array.prototype.slice.call(document.querySelectorAll('input[data-task-key]'));
        var progress = document.getElementById('todo-progress');

        function loadState() {
          try {
            var raw = window.localStorage.getItem(storageKey);
            if (!raw) return null;
            var parsed = JSON.parse(raw);
            return parsed && typeof parsed === 'object' ? parsed : null;
          } catch (e) {
            return null;
          }
        }

        function saveState(state) {
          try {
            window.localStorage.setItem(storageKey, JSON.stringify(state));
          } catch (e) {
            // Storage may be unavailable on restricted file:// origins.
          }
        }

        function updateUI() {
          var doneCount = 0;
          var nextState = {};
          checkboxes.forEach(function (box) {
            var key = box.getAttribute('data-task-key');
            var row = box.closest('[data-item-row]');
            if (box.checked) {
              doneCount += 1;
              if (row) row.classList.add('is-done');
            } else if (row) {
              row.classList.remove('is-done');
            }
            if (key) {
              nextState[key] = Boolean(box.checked);
            }
          });
          if (progress) {
            progress.textContent = doneCount + ' of ' + checkboxes.length + ' completed';
          }
          saveState(nextState);
        }

        var saved = loadState();
        if (saved) {
          checkboxes.forEach(function (box) {
            var key = box.getAttribute('data-task-key');
            if (key && Object.prototype.hasOwnProperty.call(saved, key)) {
              box.checked = Boolean(saved[key]);
            }
          });
        }

        checkboxes.forEach(function (box) {
          box.addEventListener('change', updateUI);
        });

        updateUI();
      })();
    </script>
  </body>
</html>
`;
}

export function triggerHtmlDownload(filename: string, html: string): void {
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
