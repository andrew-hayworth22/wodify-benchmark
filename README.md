# wodify-benchmark

Benchmark harness comparing the Wodify's web app (OutSystems SPA) with [a native Wails app](https://github.com/andrew-hayworth22/wodify-wails).

It measures:
- time-to-interactive
- a JS/API/render timing breakdown
- network bytes
- JS heap size
- memory across each app's processes

Cold and warm cache are measured separately.

Windows gives the cleaner comparison: WebView2 and Chrome share an engine, and process memory is
exact. macOS works, but memory is an upper bound.

The JS heap is recorded for the web app only; measure the native heap by hand.
See [docs/method.md](docs/method.md).

## Requirements

- Node 22+
- Google Chrome
- A build of wodify-wails.
- An active Wodify admin account 

## Setup

```sh
nvm use                   # Windows: nvm install 26.5.0 && nvm use 26.5.0
npm ci
cp .env.example .env      # Windows: copy .env.example .env
# edit .env: WEB_URL, WEB_READY_SELECTOR, NATIVE_PATH
npm run auth              # sign in once in the Chrome window that opens
```

`npm run auth` creates `profiles/auth`, a Chrome profile that holds your session.

If your session expires, delete `profiles/warm` and re-run `npm run auth`.

The native app uses an API key saved in the OS keyring, so sign in once by hand.

## Running

```sh
# quick check
npm run bench -- --target web --mode cold --runs 1
npm run bench -- --target native --mode cold --runs 1

# full series
npm run bench -- --target web --mode cold --runs 20
npm run bench -- --target web --mode warm --runs 20
npm run bench -- --target native --mode cold --runs 20
npm run bench -- --target native --mode warm --runs 20

# one run with a DevTools trace, for the JS parse/compile/eval breakdown
npm run bench -- --target web --mode cold --runs 1 --trace

npm run summarize         # Markdown table of p50/p95 per platform/target/mode
```

Open a `.trace.json` file in Chrome DevTools → Performance → Load profile.

## Layout

```
docs/       Documentation pages and write-ups
profiles/   Chrome profiles: auth (your signed-in session), warm (reused), cold-* (temporary per run)
results/    One JSONL file per date/platform/target/mode, plus DevTools traces from --trace
scripts/    npm entry points: auth (one-time sign-in), bench (run the benchmark), summarize (p50/p95 table)
src/        Harness code: config, Chrome launch/profiles, web and native runners, CDP and memory metrics
```