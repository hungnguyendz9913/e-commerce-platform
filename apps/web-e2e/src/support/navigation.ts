import {
  expect,
  type Frame,
  type Page,
  type Request,
  type Response,
} from '@playwright/test';

export async function reloadPaymentResult(page: Page) {
  // Payment readiness is verified by the calling journey's authoritative UI assertions.
  // An unrelated image must not keep that journey waiting for the window load event.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/\/payment-result(?:\?|$)/);
}

export function observeNavigation(page: Page) {
  const started = Date.now();
  const events: Array<Record<string, unknown>> = [];
  const pending = new Map<
    Request,
    { method: string; pathname: string; resource: string }
  >();
  const pathname = (value: string) => {
    try {
      const url = new URL(value);
      return ['http:', 'https:'].includes(url.protocol)
        ? url.pathname.slice(0, 256)
        : url.protocol;
    } catch {
      return 'unavailable';
    }
  };
  const record = (type: string, detail: Record<string, unknown> = {}) => {
    events.push({ elapsedMs: Date.now() - started, type, ...detail });
    if (events.length > 64) events.shift();
  };
  const onRequest = (request: Request) => {
    if (pending.size >= 128) pending.delete(pending.keys().next().value!);
    pending.set(request, {
      method: request.method(),
      pathname: pathname(request.url()),
      resource: request.resourceType(),
    });
  };
  const onFinished = (request: Request) => {
    pending.delete(request);
  };
  const onFailed = (request: Request) => {
    record('requestfailed', {
      method: request.method(),
      pathname: pathname(request.url()),
    });
    pending.delete(request);
  };
  const onResponse = (response: Response) => {
    if (response.status() >= 400)
      record('http-error', {
        status: response.status(),
        pathname: pathname(response.url()),
      });
  };
  const onCommit = (frame: Frame) => {
    if (frame === page.mainFrame())
      record('navigation', { pathname: pathname(frame.url()) });
  };
  const onDom = () => record('domcontentloaded');
  const onLoad = () => record('load');
  const onError = (error: Error) => record('pageerror', { name: error.name });
  page.on('request', onRequest);
  page.on('requestfinished', onFinished);
  page.on('requestfailed', onFailed);
  page.on('response', onResponse);
  page.on('framenavigated', onCommit);
  page.on('domcontentloaded', onDom);
  page.on('load', onLoad);
  page.on('pageerror', onError);
  return {
    async snapshot() {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const documentState = await Promise.race([
          page
            .evaluate(() => ({
              readyState: document.readyState,
              pathname: location.pathname,
              mainChildren:
                document.querySelector('main')?.childElementCount ?? null,
            }))
            .catch(() => null),
          new Promise<null>((resolve) => {
            timer = setTimeout(() => resolve(null), 1000);
          }),
        ]);
        // Deliberately omit queries, headers, bodies, cookies, storage and exception messages.
        return {
          events: [...events],
          pendingRequests: [...pending.values()],
          documentState,
        };
      } finally {
        if (timer) clearTimeout(timer);
      }
    },
    stop() {
      page.off('request', onRequest);
      page.off('requestfinished', onFinished);
      page.off('requestfailed', onFailed);
      page.off('response', onResponse);
      page.off('framenavigated', onCommit);
      page.off('domcontentloaded', onDom);
      page.off('load', onLoad);
      page.off('pageerror', onError);
    },
  };
}

export type NavigationObservation = ReturnType<typeof observeNavigation>;
