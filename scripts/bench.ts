import {parseArgs} from "node:util";
import { setTimeout as sleep } from 'node:timers/promises';
import {CacheMode, MemoryReading, parseCacheMode, parseTarget, Target} from "../src/types.ts";
import type {RunResult} from "../src/types.ts";
import {runWeb} from "../src/web.ts";
import {runNative} from "../src/native.ts";
import {appendResult, resultsFile} from "../src/results.ts";

const { values } = parseArgs({
    options: {
        target: {
            type: 'string',
        },
        mode: {
            type: 'string',
            default: 'cold',
        },
        runs: {
            type: 'string',
            default: '20',
        },
        trace: {
            type: 'boolean',
            default: false,
        },
        'cooldown-ms': {
            type: 'string',
            default: '3000',
        },
    },
})

function parseCli() {
    try {
        return {
            target: parseTarget(values.target ?? ''),
            mode: parseCacheMode(values.mode),
            runs: Number(values.runs),
            trace: values.trace,
            cooldownMs: Number(values['cooldown-ms']),
        }
    } catch (e) {
        console.error(e);
        process.exit(1);
    }
}

const options = parseCli();

function once (run: number): Promise<RunResult> {
    if (options.target === 'web') {
        return runWeb({
            mode: options.mode,
            run: run,
            trace: options.trace,
        });
    }
    return runNative({
        mode: options.mode,
        run: run,
    });
}

function format(n: number | undefined, unit = 'ms'): string {
    if (n === undefined || isNaN(n)) {
        return '-';
    }
    return `${Math.round(n)}${unit}`;
}

async function main() {
    if (options.mode === "warm") {
        console.log('warm-up run (not recorded)...');
        const w = await once(0);
        if (w.error) throw new Error(`warm-up failed: ${w.error}`);
        await sleep(options.cooldownMs);
    }

    const file = resultsFile(options.target, options.mode);
    console.log(`writing to ${file}`);
    for (let i = 1; i <= options.runs; i++) {
        const r = await once(i);
        appendResult(file, r);
        const mem = r.memory ? format(r.memory.privateBytes ?? r.memory.residentBytes, '') : '-';
        console.log(
            `${options.target}/${options.mode} #${i} ${r.error ? `ERROR: ${r.error}` : `tti ${format(r.ttiMs)} api ${format(r.breakdown.apiMs)} mem ${mem}B`}`
        );
        await sleep(options.cooldownMs);
    }
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
})