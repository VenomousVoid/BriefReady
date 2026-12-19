import { useRef, type KeyboardEvent } from 'react';
import { CheckSquareIcon, FileTextIcon } from './Icons';

export interface DetailsTodoTabsProps {
  active: 'details' | 'todo';
  onSelectDetails?: () => void;
  onSelectTodo?: () => void;
}

export function DetailsTodoTabs({
  active,
  onSelectDetails,
  onSelectTodo,
}: DetailsTodoTabsProps) {
  const detailsRef = useRef<HTMLButtonElement>(null);
  const todoRef = useRef<HTMLButtonElement>(null);

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'ArrowRight' || event.key === 'End') {
      event.preventDefault();
      if (document.activeElement === detailsRef.current) {
        todoRef.current?.focus();
        if (active !== 'todo') onSelectTodo?.();
      } else if (event.key === 'End') {
        todoRef.current?.focus();
      }
    } else if (event.key === 'ArrowLeft' || event.key === 'Home') {
      event.preventDefault();
      if (document.activeElement === todoRef.current) {
        detailsRef.current?.focus();
        if (active !== 'details') onSelectDetails?.();
      } else if (event.key === 'Home') {
        detailsRef.current?.focus();
      }
    }
  }

  return (
    <nav aria-label="Project views" className="view-tabs" onKeyDown={handleKeyDown}>
      <button
        aria-current={active === 'details' ? 'page' : undefined}
        className={`view-tab${active === 'details' ? ' is-active' : ''}`}
        onClick={active === 'details' ? undefined : onSelectDetails}
        ref={detailsRef}
        type="button"
      >
        <FileTextIcon />
        <span>Details</span>
      </button>
      <button
        aria-current={active === 'todo' ? 'page' : undefined}
        className={`view-tab${active === 'todo' ? ' is-active' : ''}`}
        onClick={active === 'todo' ? undefined : onSelectTodo}
        ref={todoRef}
        type="button"
      >
        <CheckSquareIcon />
        <span>TODO</span>
      </button>
    </nav>
  );
}
