import * as fs from "node:fs";
import { config } from '../src/config.ts';
import { launch, kill } from "../src/chrome.ts";
import * as readline from "node:readline/promises";

fs.mkdirSync(config.authProfileDir, { recursive: true });
const url = config.web.url();
const chrome = launch(config.authProfileDir, url);

console.log(`Chrome opened on ${config.authProfileDir} at ${url}`);
console.log('Sign in and make sure the Clients screen loads.');

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
});

await rl.question('Press Enter here when done...');
rl.close();

await kill(chrome);
console.log('Saved. Run `npm run bench -- --target web --mode cold --runs 3` to check it');