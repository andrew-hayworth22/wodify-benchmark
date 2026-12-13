import { readAllResults } from '../src/results.ts';
import type { RunResult } from '../src/types.ts';

function quantile(xs: number[], q: number): number | undefined {
    const v = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
    if (!v.length) return undefined;
    const pos = (v.length - 1) * q;
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    return v[lo] + (v[hi] - v[lo]) * (pos - lo);
}

const ms = (n?: number) => (n === undefined ? '—' : `${(n / 1000).toFixed(2)}s`);
const mb = (n?: number) => (n === undefined ? '—' : `${(n / 1024 / 1024).toFixed(0)} MB`);
const kb = (n?: number) => (n === undefined ? '—' : `${(n / 1024).toFixed(0)} KB`);

type Pick = (r: RunResult) => number | undefined;
const metrics: [string, Pick, (n?: number) => string][] = [
    ['TTI', (r) => r.ttiMs, ms],
    ['JS', (r) => r.breakdown.jsMs, ms],
    ['API', (r) => r.breakdown.apiMs, ms],
    ['Render', (r) => r.breakdown.renderMs, ms],
    ['Network', (r) => r.networkBytes, kb],
    ['JS heap', (r) => r.jsHeapUsedBytes, mb],
    ['Memory', (r) => r.memory?.privateBytes ?? r.memory?.residentBytes, mb],
];

const all = readAllResults(process.env.RESULTS_DIR);
const groups = new Map<string, RunResult[]>();
for (const r of all) {
    const key = `${r.platform} | ${r.target} | ${r.mode}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
}

const header = ['Platform', 'Target', 'Cache', 'n (failed)', ...metrics.map(([n]) => `${n} p50 / p95`)];
const rows: string[][] = [];
for (const [, rs] of [...groups].sort()) {
    const ok = rs.filter((r) => !r.error);
    const cells = metrics.map(([, pick, f]) => {
        const xs = ok.map(pick).filter((x): x is number => x !== undefined);
        return `${f(quantile(xs, 0.5))} / ${f(quantile(xs, 0.95))}`;
    });
    const { platform, target, mode } = rs[0];
    rows.push([platform, target, mode, `${ok.length} (${rs.length - ok.length})`, ...cells]);
}

// Pad every column to its widest cell; text columns left-aligned, numbers right-aligned.
const TEXT_COLUMNS = 3;
const widths = header.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
const pad = (cell: string, i: number) => (i < TEXT_COLUMNS ? cell.padEnd(widths[i]) : cell.padStart(widths[i]));
const line = (cells: string[]) => `| ${cells.map(pad).join(' | ')} |`;

console.log(line(header));
console.log(`| ${widths.map((w, i) => (i < TEXT_COLUMNS ? '-'.repeat(w) : '-'.repeat(w - 1) + ':')).join(' | ')} |`);
for (const r of rows) console.log(line(r));
console.log('\nMemory = private bytes on Windows, summed RSS on macOS (overstates shared pages).');
