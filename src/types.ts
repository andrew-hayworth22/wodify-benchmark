const TARGETS = ['web', 'native'] as const;
export type Target = typeof TARGETS[number];

export function isTarget(value: string): value is Target {
    return (TARGETS as readonly string[]).includes(value);
}

export function parseTarget(target: string): Target {
    if(isTarget(target)) return target;
    throw new Error(`Invalid target ${target}. Expected: ${TARGETS.join(', ')}`);
}

const CACHE_MODES = ['cold', 'warm'] as const;
export type CacheMode = typeof CACHE_MODES[number];

export function isCacheMode(value: string): value is CacheMode {
    return (CACHE_MODES as readonly string[]).includes(value);
}

export function parseCacheMode(value: string): CacheMode {
    if (isCacheMode(value)) return value;
    throw new Error(`Invalid cache mode: ${value}. Expected: ${TARGETS.join(', ')}`);
}

export interface MemoryReading {
    /** Sum of resident set / working set across every process counted. */
    residentBytes: number;
    /** Windows only: sum of private bytes. Closer to "memory this app costs". */
    privateBytes?: number;
    /** Number of processes counted. **/
    processCount: number;
    /** List of processes. **/
    processes: { pid: number; name: string; residentBytes: number }[];
}

export interface RunResult {
    target: Target;
    mode: CacheMode;
    run: number;
    platform: string;
    host: string;
    startedAt: string;

    /** Time to interactive: first client row with data is painted **/
    ttiMs: number;
    /** Named stage timings **/
    marks: Record<string, number>;
    /** Approximate breakdown of stages **/
    breakdown: {
        jsMs?: number;
        apiMs?: number;
        renderMs?: number;
    };

    /** Bytes over the network until ready **/
    networkBytes?: number;
    /** JS heap used at idle **/
    jsHeapUsedBytes?: number;
    memory?: MemoryReading;

    tracePath?: string;
    error?: string;
}