import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  analysis: null as object | null,
  resetWorkspace: vi.fn(),
  deleteSavedBrief: vi.fn(),
  navigate: vi.fn(),
  stateSetters: [] as Array<{ initial: unknown; setter: ReturnType<typeof vi.fn> }>,
}));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useEffect: () => {},
    useRef: (initial: unknown) => ({ current: initial }),
    useState: (initial: unknown) => {
      const setter = vi.fn();
      mocks.stateSetters.push({ initial, setter });
      return [initial, setter];
    },
  };
});

vi.mock('react-router-dom', () => ({
  Link: 'a',
  useLocation: () => ({ pathname: '/' }),
  useNavigate: () => mocks.navigate,
}));

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    isConfigured: false,
    user: null,
    authError: null,
    authBusy: false,
    signOutOpen: false,
    savedMapCount: 0,
    signingOut: false,
    clearAuthError: vi.fn(),
    signInWithGoogle: vi.fn(),
    openSignOutPrompt: vi.fn(),
    closeSignOutPrompt: vi.fn(),
    confirmSignOut: vi.fn(),
  }),
}));

vi.mock('../../context/BriefContext', () => ({
  useBrief: () => ({
    extractResponse: mocks.analysis,
    buildAuthStashSnapshot: vi.fn(),
    requestStartOver: () => mocks.resetWorkspace(),
  }),
}));

import { ConfirmDialog } from './ConfirmDialog';
import { SiteHeader } from './SiteHeader';

function findElement(node: ReactNode, type: unknown): ReactElement<Record<string, unknown>> | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const match = findElement(child, type);
      if (match) return match;
    }
    return null;
  }
  if (!isValidElement<Record<string, unknown> & { children?: ReactNode }>(node)) return null;
  if (node.type === type) return node;
  return findElement(node.props.children, type);
}

beforeEach(() => {
  mocks.analysis = null;
  mocks.resetWorkspace.mockClear();
  mocks.deleteSavedBrief.mockClear();
  mocks.navigate.mockClear();
  mocks.stateSetters.length = 0;
});

describe('shared header brand navigation', () => {
  it('links to the first page without a prompt when there is no analysis', () => {
    const tree = SiteHeader({});
    const brand = findElement(tree, 'a');
    const clickEvent = { preventDefault: vi.fn() };

    expect(brand?.props.to).toBe('/');
    (brand?.props.onClick as (event: { preventDefault: () => void }) => void)(clickEvent);
    expect(clickEvent.preventDefault).not.toHaveBeenCalled();
    expect(mocks.stateSetters[3].setter).not.toHaveBeenCalled();
  });

  it('opens confirmation before resetting an in-progress brief', () => {
    mocks.analysis = { projectType: 'website', items: [] };
    const tree = SiteHeader({});
    const brand = findElement(tree, 'a');
    const dialog = findElement(tree, ConfirmDialog);
    const clickEvent = { preventDefault: vi.fn() };

    (brand?.props.onClick as (event: { preventDefault: () => void }) => void)(clickEvent);
    expect(clickEvent.preventDefault).toHaveBeenCalledOnce();
    expect(mocks.stateSetters[3].setter).toHaveBeenCalledWith(true);
    expect(mocks.resetWorkspace).not.toHaveBeenCalled();
    expect(mocks.navigate).not.toHaveBeenCalled();

    (dialog?.props.onConfirm as () => void)();
    expect(mocks.resetWorkspace).toHaveBeenCalledOnce();
    expect(mocks.navigate).toHaveBeenCalledWith('/');
    expect(mocks.deleteSavedBrief).not.toHaveBeenCalled();
  });
});
