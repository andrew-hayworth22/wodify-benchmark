import type { MemoryReading } from '../types.ts';
import { listDarwinProcesses } from './memory-darwin.ts';
import { listWindowsProcesses } from './memory-windows.ts';

export interface ProcInfo {
  pid: number;
  ppid: number;
  name: string;
  residentBytes: number;
  privateBytes?: number;
}

async function listProcesses(): Promise<ProcInfo[]> {
  switch (process.platform) {
    case 'win32':
      return listWindowsProcesses();
    case 'darwin':
      return listDarwinProcesses();
    default:
      throw new Error(`Memory measurement not implemented for ${process.platform}`);
  }
}

/**
 * macOS: WebKit's helper processes (WebContent, Networking, GPU) are XPC services started
 * by launchd, NOT children of the app, so a process-tree walk misses them. We snapshot the
 * WebKit PIDs before launching the app and count the new ones afterwards.
 * Verify on your machine that the diff picks up exactly the app's helpers (close Safari
 * and other WebKit apps while benchmarking).
 */
const isWebKitHelper = (p: ProcInfo) => p.name.includes('com.apple.WebKit');

export async function snapshotWebKitPids(): Promise<Set<number>> {
  if (process.platform !== 'darwin') return new Set();
  return new Set((await listProcesses()).filter(isWebKitHelper).map((p) => p.pid));
}

/**
 * Sums memory across rootPid and all of its descendants, plus (macOS) any WebKit helpers
 * that appeared since `webkitBaseline` was taken.
 */
export async function measureTreeMemory(
  rootPid: number,
  webkitBaseline?: Set<number>,
): Promise<MemoryReading> {
  const all = await listProcesses();
  const byParent = new Map<number, ProcInfo[]>();
  for (const p of all) {
    const list = byParent.get(p.ppid) ?? [];
    list.push(p);
    byParent.set(p.ppid, list);
  }

  const counted = new Map<number, ProcInfo>();
  const stack = all.filter((p) => p.pid === rootPid);
  while (stack.length) {
    const p = stack.pop()!;
    if (counted.has(p.pid)) continue;
    counted.set(p.pid, p);
    stack.push(...(byParent.get(p.pid) ?? []));
  }

  if (webkitBaseline) {
    for (const p of all) {
      if (isWebKitHelper(p) && !webkitBaseline.has(p.pid)) counted.set(p.pid, p);
    }
  }

  if (counted.size === 0) throw new Error(`Process ${rootPid} not found`);

  const procs = [...counted.values()];
  const hasPrivate = procs.every((p) => p.privateBytes !== undefined);
  return {
    residentBytes: procs.reduce((s, p) => s + p.residentBytes, 0),
    privateBytes: hasPrivate ? procs.reduce((s, p) => s + (p.privateBytes ?? 0), 0) : undefined,
    processCount: procs.length,
    processes: procs.map(({ pid, name, residentBytes }) => ({ pid, name, residentBytes })),
  };
}
