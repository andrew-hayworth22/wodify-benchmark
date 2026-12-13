import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { ProcInfo } from './memory.ts';

const run = promisify(execFile);

const PS_QUERY =
  'Get-CimInstance Win32_Process | ' +
  'Select-Object ProcessId,ParentProcessId,Name,WorkingSetSize,PrivatePageCount | ' +
  'ConvertTo-Json -Compress';

interface Win32Proc {
  ProcessId: number;
  ParentProcessId: number;
  Name: string;
  WorkingSetSize: number;
  /** Despite the name, Win32_Process.PrivatePageCount is reported in bytes. */
  PrivatePageCount: number;
}

export async function listWindowsProcesses(): Promise<ProcInfo[]> {
  const { stdout } = await run('powershell.exe', ['-NoProfile', '-Command', PS_QUERY], {
    maxBuffer: 32 * 1024 * 1024,
  });
  const rows = JSON.parse(stdout) as Win32Proc[];
  return rows.map((r) => ({
    pid: r.ProcessId,
    ppid: r.ParentProcessId,
    name: r.Name,
    residentBytes: Number(r.WorkingSetSize),
    privateBytes: Number(r.PrivatePageCount),
  }));
}
