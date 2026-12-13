import {CacheMode, RunResult} from "./types.ts";
import {coldProfile, kill, launch, waitForCdp, warmProfile} from "./chrome.ts";
import { setTimeout as sleep } from 'node:timers/promises';
import {config} from "./config.ts";
import {chromium} from "playwright";
import {collectGarbage, jsHeapUsed, startNetworkCounter, webTimings} from "./metrics/cdp.ts";
import path from "node:path";
import {measureTreeMemory} from "./metrics/memory.ts";
import fs from "node:fs";

export interface WebRunOptions {
    mode: CacheMode;
    run: number;
    trace: boolean;
}

export async function runWeb(opts: WebRunOptions): Promise<RunResult> {
    const profileDir = opts.mode === 'cold' ? coldProfile() : warmProfile();
    const chrome = launch(profileDir);
    const result: RunResult = {
        target: "web",
        mode: opts.mode,
        run: opts.run,
        platform: config.platform,
        host: config.hostname,
        startedAt: new Date().toISOString(),
        ttiMs: NaN,
        marks: {},
        breakdown: {},
    };

    try {
        const browser = await chromium.connectOverCDP(await waitForCdp(profileDir));
        const context = browser.contexts()[0];
        const page = context.pages()[0] ?? (await context.newPage());
        const cdp = await context.newCDPSession(page);
        const net = await startNetworkCounter(cdp);

        if (opts.trace) {
            result.tracePath = path.join(
                config.resultsDir,
                `${result.startedAt.replace(/[:.]/g, '-')}_web_${opts.mode}_${opts.run}.trace.json`,
            );
            await browser.startTracing(page, { path: result.tracePath, screenshots: false });
        }

        // Chrome keeps only 150 resource-timing entries by default; the app loads far more, so the
        // API calls that come after the scripts were being dropped. Passed as a string to avoid tsx's __name.
        await page.addInitScript('performance.setResourceTimingBufferSize(10000)');

        await page.goto(config.web.url(), { waitUntil: 'commit', timeout: config.runTimeoutMs });

        const readyHandle = await page.waitForFunction(
            (sel) => (document.querySelector(sel) ? performance.now() : false),
            config.web.readySelector(),
            { polling: "raf", timeout: config.runTimeoutMs },
        );
        result.ttiMs = (await readyHandle.jsonValue()) as number;
        result.networkBytes = net.total();

        const t = await webTimings(page, config.web.apiUrlMatch());
        result.marks = { ...t.marks, ready: result.ttiMs };
        result.breakdown = {
            jsMs: t.jsMs,
            apiMs: t.apiMs,
            renderMs: t.marks.lastApiEnd !== undefined ? result.ttiMs - t.marks.lastApiEnd : undefined,
        };

        if (opts.trace) {
            await browser.stopTracing();
        }

        await sleep(config.idleMs);
        await collectGarbage(cdp);
        result.jsHeapUsedBytes = await jsHeapUsed(cdp);
        result.memory = await measureTreeMemory(chrome.pid!);

        await browser.close().catch(() => undefined);
    } catch (err) {
        result.error = err instanceof Error ? err.message : String(err);
    } finally {
        await kill(chrome)
        if (opts.mode === 'cold') fs.rmSync(profileDir, { recursive: true, force: true });
    }
    return result;
}