export type ClientLinkPollOutcome =
  | 'active'
  | 'none'
  | 'terminal'
  | 'failed'
  | { type: 'submitted'; linkId: string };

export function getClientLinkPollOutcome(
  statusCode: number,
  data?: { state?: string | null; linkId?: string },
): ClientLinkPollOutcome {
  if (statusCode === 429 || statusCode < 200 || statusCode >= 300) return 'failed';
  if (!data?.state || !data.linkId) return 'none';
  if (data.state === 'active') return 'active';
  if (data.state === 'submitted') return { type: 'submitted', linkId: data.linkId };
  return 'terminal';
}

interface ClientLinkPoller {
  start(): void;
  resume(): void;
  stop(): void;
}

export function createClientLinkPoller(
  check: () => Promise<ClientLinkPollOutcome>,
  onSubmitted: (linkId: string) => void,
  isVisible: () => boolean,
): ClientLinkPoller {
  let stopped = false;
  let inFlight = false;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;

  function clearTimer() {
    if (timer) clearTimeout(timer);
    timer = null;
  }

  function schedule(delay: number) {
    clearTimer();
    timer = setTimeout(() => {
      timer = null;
      void poll();
    }, delay);
  }

  async function poll() {
    if (stopped || inFlight || !isVisible()) return;
    inFlight = true;
    const outcome = await check();
    inFlight = false;

    if (stopped || !isVisible()) return;
    if (outcome === 'active') {
      failures = 0;
      schedule(3000);
    } else if (outcome === 'failed') {
      failures += 1;
      schedule(failures >= 3 ? 10000 : 3000);
    } else if (typeof outcome === 'object' && outcome.type === 'submitted') {
      onSubmitted(outcome.linkId);
    }
  }

  return {
    start() {
      void poll();
    },
    resume() {
      clearTimer();
      void poll();
    },
    stop() {
      stopped = true;
      clearTimer();
    },
  };
}
