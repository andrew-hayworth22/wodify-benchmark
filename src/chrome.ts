import {config} from "./config.ts";
import {ChildProcess, spawn} from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import * as fs from "node:fs";
import path from "node:path";

/** Cache directories inside a Chrome profile that make a run "warm". */
const CHROME_CACHE_DIRS = [
    ['Default', 'Cache'],
    ['Default', 'Code Cache'],
    ['Default', 'GPUCache'],
    ['Default', 'Service Worker', 'CacheStorage'],
    ['Default', 'Service Worker', 'ScriptCache'],
    ['ShaderCache'],
    ['GrShaderCache'],
]

/** Flags applied to all Chrome launches. **/
function flags(userDataDir: string): string[] {
    const flags = [
        // Port 0 lets Chrome pick a free port and write it to DevToolsActivePort in the profile.
        '--remote-debugging-port=0',
        `--user-data-dir=${userDataDir}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-extensions',
    ];
    if (process.platform === 'darwin') {
        flags.push('--use-mock-keychain');
    }
    return flags;
}

/** Launches an instance of Chrome. **/
export function launch(userDataDir: string, url = 'about:blank'): ChildProcess {
    // Remove a port file left by a previous launch on this profile so waitForCdp can't read a stale port.
    fs.rmSync(devToolsPortFile(userDataDir), { force: true });
    return spawn(config.web.chromePath(), [...flags(userDataDir), url], {
        stdio: 'ignore',
    });
}

/** Resolves true once the child exits, or false after timeoutMs. **/
function waitForExit(child: ChildProcess, timeoutMs: number): Promise<boolean> {
    if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve(true);
    return Promise.race([
        new Promise<boolean>((r) => child.once('exit', () => r(true))),
        sleep(timeoutMs).then(() => false),
    ]);
}

/** Kills an instance of Chrome. **/
export async function kill(child: ChildProcess): Promise<void> {
    if (child.exitCode !== null || child.signalCode !== null || child.pid === undefined) return;
    if (process.platform === 'win32') {
        // Without /F, taskkill asks the windows to close, so Chrome shuts down cleanly and
        // flushes cookies to disk. A forced kill loses the session written by `npm run auth`.
        // No /T here: with it, taskkill won't signal the parent while its (windowless) children run.
        spawn('taskkill', ['/PID', String(child.pid)], { stdio: 'ignore' });
        if (!(await waitForExit(child, 5000))) {
            spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
            await waitForExit(child, 1000);
        }
    }
    else {
        child.kill('SIGTERM');
        await waitForExit(child, 1000);
    }
    // Wait a sec for the OS to release lock
    await sleep(1000)
}

function devToolsPortFile(userDataDir: string): string {
    return path.join(userDataDir, 'DevToolsActivePort');
}

/** Waits for a CDP endpoint on a known port, e.g. the native app's WebView2 started with CDP_PORT. **/
export async function waitForCdpOnPort(port: number, timeoutMs = 20_000): Promise<string> {
    const url = `http://127.0.0.1:${port}`;
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
        try {
            const res = await fetch(`${url}/json/version`);
            if (res.ok) return url;
        } catch {}
        await sleep(100);
    }
    throw new Error(`CDP endpoint on port ${port} did not come up within ${timeoutMs}ms`);
}

/** Waits for the Chrome using this profile to write its CDP port, then for that endpoint to respond. **/
export async function waitForCdp(userDataDir: string, timeoutMs = 20_000): Promise<string> {
    const file = devToolsPortFile(userDataDir);
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
        try {
            const port = fs.readFileSync(file, 'utf8').split('\n')[0].trim();
            if (port) {
                const url = `http://127.0.0.1:${port}`;
                const res = await fetch(`${url}/json/version`);
                if (res.ok) return url;
            }
        } catch {}
        await sleep(100);
    }
    throw new Error(`Chrome using ${userDataDir} did not expose a CDP endpoint within ${timeoutMs}ms`);
}

/** Creates a new cold profile by copying the logged-in profile and stripping its caches. */
export function coldProfile(): string {
    if (!fs.existsSync(config.authProfileDir)) {
        throw new Error('No auth profile. Run `npm run auth` first.');
    }
    const dir = fs.mkdtempSync(path.join(config.root, 'profiles', 'cold-'));
    fs.cpSync(config.authProfileDir, dir, { recursive: true });
    for (const parts of CHROME_CACHE_DIRS) {
        fs.rmSync(path.join(dir, ...parts), { recursive: true, force: true });
    }
    return dir;
}

/** Returns the reused warm profile */
export function warmProfile(): string {
    if (fs.existsSync(config.warmProfileDir)) {
        return config.warmProfileDir;
    }
    if (!fs.existsSync(config.authProfileDir)) {
        throw new Error('No auth profile. Run `npm run auth` first.');
    }
    fs.cpSync(config.authProfileDir, config.warmProfileDir, { recursive: true });
    return config.warmProfileDir;
}
