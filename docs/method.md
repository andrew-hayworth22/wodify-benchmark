# Measurement method

## What "interactive" means

**The first Clients row with real data is in the DOM.**
- Web: `WEB_READY_SELECTOR` checked once per animation frame, timed with the page's own
  `performance.now()` (zero = navigation start).
- Native: the `first_render` mark, sent right after Svelte applies the data to the DOM.

## Where t0 is

- **Web:** navigation start, with Chrome already running. That matches a user who has the browser open and goes to the app.
- **Native:** the moment the harness spawns the process. That matches opening the app.
  The native result also has `nav_start`, so you can report "webview navigation start → ready"
  as the closer like-for-like number. Report both and say which is which.

## Cold and warm

| | Web | Native |
|---|---|---|
| Cold | Fresh copy of the logged-in profile, all Chrome cache dirs removed | Webview cache dirs in `NATIVE_COLD_CLEAR_DIRS` removed |
| Warm | Same profile every run after one unrecorded warm-up; Chrome restarted per run | Nothing removed; one unrecorded warm-up launch |

## Breakdown fields

| Field | Web | Native |
|---|---|---|
| `jsMs` | Union of script download intervals (Resource Timing). **Excludes parse/eval.** Use `--trace` and DevTools for parse, compile and evaluate. | `nav_start` → `app_mounted`: load, parse and run the local bundle |
| `apiMs` | Union of intervals for requests matching `WEB_API_URL_MATCH` | `api_start` → `api_end` around `ListClients` |
| `renderMs` | Last API response end → ready | `api_end` → `first_render` |

These are not perfectly symmetric, but give an idea of how each application loads. 

## Memory

Read after `IDLE_MS` at idle.
- **Windows:** sum of private bytes across the app's whole process tree (Chrome: browser,
  renderer, GPU, utility; Wails: the app plus `msedgewebview2.exe` children).
- **macOS:** sum of RSS across the processes **plus** WebKit helper processes that appeared after
  launch. RSS double-counts shared pages, so Mac memory numbers are an upper bound.

Process memory is the headline number. The JS heap is part of it.

## JS heap

- **Web:** recorded on every run, over CDP, after a forced GC (`jsHeapUsedBytes`).
- **Native:** not recorded, on either platform.
  - macOS: WKWebView doesn't speak CDP.
  - Windows: WebView2 is Chromium, but Wails' WebView2 loader clears
    `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` at startup, and Wails has no option for extra browser
    arguments, so the webview can't be started with a remote debugging port.

To compare heaps, measure both apps by hand, the same way:

1. Build the native app with the inspector enabled: `wails build -devtools`. Use this build only
   for heap snapshots; time runs with the normal `wails build`.
2. Open each app to the Clients screen and wait a few seconds at idle.
3. Native: press Ctrl+Shift+F12 (the devtools build has no right-click menu). Web: Chrome DevTools. In both, Memory → Heap snapshot (this
   runs a GC first).
4. Take three snapshots per app and report the median.

Compare these snapshots with each other, not with the automated web `jsHeapUsedBytes`: a
snapshot's size is close to it but not the same measurement.

## Fairness points

- Same machines (one Mac, one Windows), on AC power, other apps/browsers closed.
- Same wireless network.
- Same account, location and data set.
- Same page size on both sides (the web screen's default vs. `pageSize` in the native app).
- Note Chrome version, WebView2 runtime version, OS version, commit hashes of both repos.
- Same number of runs per series. Note failures.
- Note feature gap between the two Clients screens.