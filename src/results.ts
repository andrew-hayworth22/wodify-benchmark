import {CacheMode, RunResult, Target} from "./types.ts";
import {config} from "./config.ts";
import fs from "node:fs";
import path from "node:path";

/** File to store results to given the target and cache mode. **/
export function resultsFile(target: Target, mode: CacheMode): string {
    const day = new Date().toISOString().slice(0, 10);
    fs.mkdirSync(config.resultsDir, { recursive: true });
    return path.join(config.resultsDir, `${day}_${config.platform}_${target}_${mode}.jsonl`);
}

/** Appends a run result to the given file **/
export function appendResult(file: string, result: RunResult): void {
    fs.appendFileSync(file, JSON.stringify(result) + '\n');
}

/** Reads all results from the results directory **/
export function readAllResults(dir = config.resultsDir): RunResult[] {
    if (!fs.existsSync(dir)) return [];
    return fs
        .readdirSync(dir)
        .filter((file) => file.endsWith(".jsonl"))
        .flatMap((file) =>
            fs
                .readFileSync(path.join(dir, file), 'utf8')
                .split('\n')
                .filter(Boolean)
                .map((line) => JSON.parse(line) as RunResult),
        );
}