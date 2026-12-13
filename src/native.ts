import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright';
import { config } from './config.ts';
import { collectGarbage, jsHeapUsed } from './metrics/cdp.ts';
import { measureTreeMemory, snapshotWebKitPids } from './metrics/memory.ts';
import type { CacheMode, RunResult } from './types.ts';
import { kill, waitForCdpOnPort } from './chrome.ts';

export interface NativeRunOptions {
    mode: CacheMode;
    run: number;
}

/** A line the app writes to WODIFY_BENCH_OUT. See docs/native-instrumentation.md. */
interface BenchLine {
    name: string;
    /** Unix epoch milliseconds (float). */
    t: number;
    value?: number;
}

/** Mark the frontend sends once the first Clients row with data is painted. */
const READY_MARK = 'first_render';

function readMarks(file: string): BenchLine[] {
    if (!fs.existsSync(file)) return [];
    return fs
        .readFileSync(file, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l) as BenchLine);
}

async function waitForMark(file: string, name: string, timeoutMs: number): Promise<BenchLine[]> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        const lines = readMarks(file);
        if (lines.some((l) => l.name === name)) return lines;
        await sleep(25);
    }
    throw new Error(`App never wrote mark "${name}" within ${timeoutMs}ms`);
}

/**
 * One measured launch of the Wails app straight to the Clients screen.
 *
 * t0 is the moment the harness spawns the process, so ttiMs includes process start and
 * webview creation -- the native equivalent of "open the app". The marks let the report
 * also show time from webview navigation start, which is the closer match to the web number.
 *
 * cold: NATIVE_COLD_CLEAR_DIRS removed first (webview caches). OS file cache is not flushed;
 *       see docs/method.md.
 * warm: nothing cleared; the caller does an unrecorded warm-up launch first.
 */
export async function runNative(opts: NativeRunOptions): Promise<RunResult> {
    if (opts.mode === 'cold') {
        for (const dir of config.native.coldClearDirs()) fs.rmSync(dir, { recursive: true, force: true });
    }

    const benchOut = path.join(os.tmpdir(), `wodify-bench-${process.pid}-${Date.now()}.jsonl`);
    const webkitBaseline = await snapshotWebKitPids();

    const env: NodeJS.ProcessEnv = { ...process.env, WODIFY_BENCH_OUT: benchOut };
    if (process.platform === 'win32') {
        // WebView2 is Chromium: this lets Playwright attach for heap readings.
        env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = `--remote-debugging-port=${config.cdpPort}`;
    }

    const result: RunResult = {
        target: 'native',
        mode: opts.mode,
        run: opts.run,
        platform: config.platform,
        host: config.hostname,
        startedAt: new Date().toISOString(),
        ttiMs: NaN,
        marks: {},
        breakdown: {},
    };

    const t0 = performance.timeOrigin + performance.now();
    const app = spawn(config.native.path(), [], { env, stdio: 'ignore' });

    try {
        const lines = await waitForMark(benchOut, READY_MARK, config.runTimeoutMs);

        // First occurrence of each mark, relative to spawn.
        for (const l of lines) {
            if (!(l.name in result.marks)) result.marks[l.name] = l.t - t0;
        }
        const m = result.marks;
        result.ttiMs = m[READY_MARK];
        result.breakdown = {
            // Local bundle: webview navigation start -> Svelte app mounted.
            jsMs: m.nav_start !== undefined && m.app_mounted !== undefined ? m.app_mounted - m.nav_start : undefined,
            apiMs: m.api_start !== undefined && m.api_end !== undefined ? m.api_end - m.api_start : undefined,
            renderMs: m.api_end !== undefined ? m[READY_MARK] - m.api_end : undefined,
        };
        result.networkBytes = lines.filter((l) => l.name === 'net_bytes').at(-1)?.value;

        await sleep(config.idleMs);

        if (process.platform === 'win32') {
            const browser = await chromium.connectOverCDP(await waitForCdpOnPort(config.cdpPort));
            const ctx = browser.contexts()[0];
            const page = ctx?.pages()[0];
            if (page) {
                const cdp = await ctx.newCDPSession(page);
                await collectGarbage(cdp);
                result.jsHeapUsedBytes = await jsHeapUsed(cdp);
            }
            // Deliberately no browser.close(): over CDP it can close the target itself, which would
            // tear down the app's webview before the memory reading. The app is killed below.
            void browser;
        }

        result.memory = await measureTreeMemory(
            app.pid!,
            process.platform === 'darwin' ? webkitBaseline : undefined,
        );
    } catch (err) {
        result.error = err instanceof Error ? err.message : String(err);
    } finally {
        await kill(app);
        fs.rmSync(benchOut, { force: true });
    }
    return result;
}
