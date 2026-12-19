import { afterEach, describe, expect, it, vi } from 'vitest';
import { createClientLinkPoller, getClientLinkPollOutcome } from './clientLinkPolling';

afterEach(() => {
  vi.useRealTimers();
});

describe('client link status polling', () => {
  it('continues polling after a failed status check such as HTTP 429', async () => {
    vi.useFakeTimers();
    const check = vi.fn()
      .mockResolvedValueOnce(getClientLinkPollOutcome(429))
      .mockResolvedValueOnce('active');
    const poller = createClientLinkPoller(check, vi.fn(), () => true);

    poller.start();
    await vi.waitFor(() => expect(check).toHaveBeenCalledTimes(1));
    await vi.advanceTimersByTimeAsync(3000);

    expect(check).toHaveBeenCalledTimes(2);
    poller.stop();
  });

  it('backs off after three consecutive failures', async () => {
    vi.useFakeTimers();
    const check = vi.fn().mockResolvedValue('failed');
    const poller = createClientLinkPoller(check, vi.fn(), () => true);

    poller.start();
    await vi.waitFor(() => expect(check).toHaveBeenCalledTimes(1));
    await vi.advanceTimersByTimeAsync(3000);
    await vi.advanceTimersByTimeAsync(3000);
    expect(check).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(9999);
    expect(check).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(1);
    expect(check).toHaveBeenCalledTimes(4);
    poller.stop();
  });
});
