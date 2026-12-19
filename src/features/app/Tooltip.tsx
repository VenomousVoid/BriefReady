import {
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

export interface TooltipProps {
  content: ReactNode;
  children: ReactElement<Record<string, unknown>>;
  placement?: 'top' | 'bottom';
  delay?: number;
  className?: string;
}

const VIEWPORT_PADDING = 8;
const OFFSET = 8;

export function Tooltip({
  content,
  children,
  placement = 'top',
  delay = 300,
  className,
}: TooltipProps) {
  const tooltipId = useId();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLSpanElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoveredRef = useRef(false);
  const focusedRef = useRef(false);
  const dismissedByEscapeRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const scheduleOpen = useCallback(() => {
    if (!content) return;
    clearTimer();
    dismissedByEscapeRef.current = false;
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      if (hoveredRef.current || focusedRef.current) {
        setOpen(true);
      }
    }, delay);
  }, [clearTimer, content, delay]);

  const closeImmediately = useCallback(() => {
    clearTimer();
    setOpen(false);
  }, [clearTimer]);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    const tip = tooltipRef.current;
    if (!trigger || !tip || typeof window === 'undefined') return;

    const triggerRect = trigger.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();

    let resolvedPlacement: 'top' | 'bottom' = placement;
    const spaceAbove = triggerRect.top - OFFSET - VIEWPORT_PADDING;
    const spaceBelow = window.innerHeight - triggerRect.bottom - OFFSET - VIEWPORT_PADDING;

    if (placement === 'top' && tipRect.height > spaceAbove && spaceBelow > spaceAbove) {
      resolvedPlacement = 'bottom';
    } else if (placement === 'bottom' && tipRect.height > spaceBelow && spaceAbove > spaceBelow) {
      resolvedPlacement = 'top';
    }

    const rawTop =
      resolvedPlacement === 'top'
        ? triggerRect.top - tipRect.height - OFFSET
        : triggerRect.bottom + OFFSET;
    const maxTop = Math.max(VIEWPORT_PADDING, window.innerHeight - tipRect.height - VIEWPORT_PADDING);
    const clampedTop = Math.min(Math.max(VIEWPORT_PADDING, rawTop), maxTop);

    const rawLeft = triggerRect.left + triggerRect.width / 2 - tipRect.width / 2;
    const maxLeft = Math.max(VIEWPORT_PADDING, window.innerWidth - tipRect.width - VIEWPORT_PADDING);
    const clampedLeft = Math.min(Math.max(VIEWPORT_PADDING, rawLeft), maxLeft);

    tip.style.top = `${Math.round(clampedTop)}px`;
    tip.style.left = `${Math.round(clampedLeft)}px`;
    tip.dataset.placement = resolvedPlacement;
    tip.dataset.positioned = 'true';
  }, [placement]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, content, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const handleReposition = () => updatePosition();
    window.addEventListener('scroll', handleReposition, true);
    window.addEventListener('resize', handleReposition);
    return () => {
      window.removeEventListener('scroll', handleReposition, true);
      window.removeEventListener('resize', handleReposition);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    return () => clearTimer();
  }, [clearTimer]);

  if (!content) {
    return children;
  }

  function handleMouseEnter(_event: MouseEvent<HTMLSpanElement>) {
    hoveredRef.current = true;
    scheduleOpen();
  }

  function handleMouseLeave(_event: MouseEvent<HTMLSpanElement>) {
    hoveredRef.current = false;
    if (!focusedRef.current || dismissedByEscapeRef.current) {
      closeImmediately();
    }
  }

  function handleFocus(_event: FocusEvent<HTMLSpanElement>) {
    focusedRef.current = true;
    scheduleOpen();
  }

  function handleBlur(event: FocusEvent<HTMLSpanElement>) {
    const nextTarget = event.relatedTarget as Node | null;
    if (nextTarget && event.currentTarget.contains(nextTarget)) return;
    focusedRef.current = false;
    dismissedByEscapeRef.current = false;
    if (!hoveredRef.current) {
      closeImmediately();
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLSpanElement>) {
    if (event.key === 'Escape' && (open || timerRef.current !== null)) {
      dismissedByEscapeRef.current = true;
      closeImmediately();
    }
  }

  const childElement = isValidElement(children)
    ? cloneElement(children, {
        'aria-describedby': open
          ? [
              typeof children.props['aria-describedby'] === 'string'
                ? children.props['aria-describedby']
                : '',
              tooltipId,
            ]
              .filter(Boolean)
              .join(' ')
          : children.props['aria-describedby'],
      })
    : children;

  const tooltipNode =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="ui-tooltip"
            data-placement={placement}
            id={tooltipId}
            onMouseEnter={() => {
              hoveredRef.current = true;
              clearTimer();
            }}
            onMouseLeave={() => {
              hoveredRef.current = false;
              if (!focusedRef.current) {
                closeImmediately();
              }
            }}
            ref={tooltipRef}
            role="tooltip"
          >
            {content}
          </div>,
          document.body,
        )
      : null;

  return (
    <span
      className={className ? `tooltip-trigger ${className}` : 'tooltip-trigger'}
      onBlur={handleBlur}
      onFocus={handleFocus}
      onKeyDown={handleKeyDown}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      ref={triggerRef}
    >
      {childElement}
      {tooltipNode}
    </span>
  );
}
