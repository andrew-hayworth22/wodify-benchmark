import path from 'node:path'
import os from 'node:os'

const root = path.resolve(import.meta.dirname, '..')

function env(name: string, fallback?: string): string {
    const v = process.env[name]?.trim();
    if (v) return v;
    if (fallback !== undefined) return fallback;
    throw new Error(`Missing required environment variable: ${name}`);
}

function defaultChromePath(): string {
    switch (process.platform) {
        case 'darwin':
            return '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
        case 'win32':
            return 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
        default:
            return '/usr/bin/google-chrome';
    }
}

export const config = {
    root,
    platform: process.platform,
    hostname: os.hostname(),
    resultsDir: path.join(root, 'results'),
    authProfileDir: path.join(root, 'profiles', 'auth'),
    warmProfileDir: path.join(root, 'profiles', 'warm'),

    web: {
        url: () => env('WEB_URL'),
        readySelector: () => env('WEB_READY_SELECTOR'),
        apiUrlMatch: () => env('WEB_API_URL_MATCH', '/screenservices'),
        chromePath: () => env('WEB_CHROME_PATH', defaultChromePath()),
    },
    native: {
        path: () => path.resolve(root,  env('NATIVE_PATH')),
        coldClearDirs: () => env('NATIVE_COLD_CLEAR_DIRS', '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
    },
    idleMs: Number(env('IDLE_MS', '5000')),
    runTimeoutMs: Number(env('RUNTIME_MS', '60000')),
    cdpPort: Number(env('CDP_PORT', '9222')),
}

