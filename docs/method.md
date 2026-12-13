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

Read after `IDLE_MS` at idle, after a forced GC where CDP is available.
- **Windows:** sum of private bytes across the app's whole process tree (Chrome: browser,
  renderer, GPU, utility; Wails: the app plus `msedgewebview2.exe` children).
- **macOS:** sum of RSS across the processes **plus** WebKit helper processes that appeared after
  launch. RSS double-counts shared pages, so Mac memory numbers are an upper bound.

## Fairness points

- Same machines (one Mac, one Windows), on AC power, other apps/browsers closed.
- Same wireless network.
- Same account, location and data set.
- Same page size on both sides (the web screen's default vs. `pageSize` in the native app).
- Note Chrome version, WebView2 runtime version, OS version, commit hashes of both repos.
- Same number of runs per series. Note failures.
- Note feature gap between the two Clients screens.