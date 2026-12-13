import type { CDPSession, Page } from 'playwright';

/** Counts bytes received over the wire. */
export async function startNetworkCounter(cdp: CDPSession) {
  let bytes = 0;
  await cdp.send('Network.enable');
  cdp.on('Network.loadingFinished', (e) => {
    bytes += e.encodedDataLength;
  });
  return { total: () => bytes };
}

/** Reports the size of the JS heap. **/
export async function jsHeapUsed(cdp: CDPSession): Promise<number | undefined> {
  await cdp.send('Performance.enable');
  const { metrics } = await cdp.send('Performance.getMetrics');
  return metrics.find((m) => m.name === 'JSHeapUsedSize')?.value;
}

/** Forces a GC so the idle reading isn't just garbage from startup. */
export async function collectGarbage(cdp: CDPSession): Promise<void> {
  await cdp.send('HeapProfiler.collectGarbage').catch(() => undefined);
}

export interface WebTimings {
  marks: Record<string, number>;
  /** Timespan covering all script downloads excluding parse/eval **/
  jsMs: number;
  /** Union of intervals for resources whose URL matches apiUrlMatch. **/
  apiMs: number;
}

/** Total time covered by a set of possibly overlapping [start, end] spans. **/
function union(spans: [number, number][]): number {
  const sorted = [...spans].sort((a, b) => a[0] - b[0]);
  let total = 0;
  let cur: [number, number] | null = null;
  for (const s of sorted) {
    if (!cur || s[0] > cur[1]) {
      if (cur) total += cur[1] - cur[0];
      cur = [s[0], s[1]];
    } else cur[1] = Math.max(cur[1], s[1]);
  }
  if (cur) total += cur[1] - cur[0];
  return total;
}

/** Pulls Navigation + Resource Timing from the page. **/
export async function webTimings(page: Page, apiUrlMatch: string): Promise<WebTimings> {
  // Keep this callback free of named inner functions: tsx (esbuild keepNames) wraps them in
  // __name(), which doesn't exist in the browser. Collect raw spans here, compute in Node.
  const raw = await page.evaluate((apiMatch) => {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
    const res = performance.getEntriesByType('resource') as PerformanceResourceTiming[];

    const scripts = res.filter((r) => r.initiatorType === 'script' || r.name.endsWith('.js'));
    const api = res.filter((r) => r.name.includes(apiMatch));

    return {
      responseStart: nav.responseStart,
      domContentLoaded: nav.domContentLoadedEventEnd,
      load: nav.loadEventEnd,
      scriptSpans: scripts.map((r) => [r.startTime, r.responseEnd] as [number, number]),
      apiSpans: api.map((r) => [r.startTime, r.responseEnd] as [number, number]),
    };
  }, apiUrlMatch);

  return {
    marks: {
      responseStart: raw.responseStart,
      domContentLoaded: raw.domContentLoaded,
      load: raw.load,
      ...(raw.apiSpans.length ? { lastApiEnd: Math.max(...raw.apiSpans.map((s) => s[1])) } : {}),
    },
    jsMs: union(raw.scriptSpans),
    apiMs: union(raw.apiSpans),
  };
}
