import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { ProcInfo } from './memory.ts';

const run = promisify(execFile);

/** `ps` RSS is in KiB. RSS counts shared framework pages per process, so sums overstate. */
export async function listDarwinProcesses(): Promise<ProcInfo[]> {
  const { stdout } = await run('ps', ['-axo', 'pid=,ppid=,rss=,comm='], {
    maxBuffer: 16 * 1024 * 1024,
  });
  return stdout
    .split('\n')
    .map((line) => line.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/))
    .filter((m): m is RegExpMatchArray => m !== null)
    .map((m) => ({
      pid: Number(m[1]),
      ppid: Number(m[2]),
      residentBytes: Number(m[3]) * 1024,
      name: m[4],
    }));
}
