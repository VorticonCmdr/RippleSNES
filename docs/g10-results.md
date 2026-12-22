# G10 Browser scheduling results

Use `poll` in the [G10 player](g10.md) when audio continuity during page
work matters. With cross-origin isolation, its worker read the shared
audio counters directly and kept the worklet supplied throughout every
160 ms page stall. The main thread delivered the lowest median input
latency on all three engines. Select `?schedule=main` to prioritize it.

| Browser | Main median | Poll median | Added latency | Main stall underruns | Poll stall underruns |
| --- | ---: | ---: | ---: | ---: | ---: |
| Chrome | 15.2 ms | 25.7 ms | 10.5 ms | 48 | 0 |
| Firefox | 13.3 ms | 16.4 ms | 3.1 ms | 41 | 0 |
| WebKit | 9.4 ms | 16.2 ms | 6.8 ms | 51 | 0 |

All 46 trials finished warmup, steady input and resume with zero
underruns in those intervals. The deliberate page stall separated the
schedulers. In WebKit, `late-copy` used the same ring and drawing path
as `poll` but relied on messages to report consumption. It ran short
in 99 audio render quanta across two stalls. With direct counter reads
it ran short in none. On ordinary hosting, the fallback delivered sound
on all three engines but WebKit again ran short during the stall.

## Isolated SIMD runs

Each row combines two trials. Median and nearest-rank p95 use all 48
input transitions. Skipped pictures and underrun counts are totals.
Resume time is the median across the two trials. See the [mode table](g10.md#select-a-scheduling-mode)
and [raw runs](g10-data/runs.csv).

| Browser | Mode | Median ms | p95 ms | Skipped/advanced | Skipped % | Steady underruns | Stall underruns | Resume ms | Resume underruns |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome | main | 15.2 | 28.4 | 26/116 | 22.4% | 0 | 48 | 28.1 | 0 |
| Chrome | worker | 27.7 | 47.9 | 23/157 | 14.6% | 0 | 0 | 26.4 | 0 |
| Chrome | offscreen | 45.5 | 65.9 | 39/209 | 18.7% | 0 | 0 | 25.1 | 0 |
| Chrome | shared | 45.4 | 67.2 | 35/207 | 16.9% | 0 | 0 | 35.0 | 0 |
| Chrome | adaptive | 45.6 | 51.8 | 10/202 | 5.0% | 0 | 0 | 25.0 | 0 |
| Chrome | late | 35.6 | 44.4 | 13/174 | 7.5% | 0 | 0 | 27.4 | 0 |
| Chrome | late-copy | 21.3 | 31.6 | 9/133 | 6.8% | 0 | 0 | 27.1 | 0 |
| Chrome | poll | 25.7 | 36.2 | 26/146 | 17.8% | 0 | 0 | 27.4 | 0 |
| WebKit | main | 9.4 | 17.5 | 6/100 | 6.0% | 0 | 51 | 8.5 | 0 |
| WebKit | worker | 24.3 | 33.4 | 1/145 | 0.7% | 0 | 40 | 24.6 | 0 |
| WebKit | offscreen | 37.0 | 48.9 | 14/178 | 7.9% | 0 | 43 | 24.1 | 0 |
| WebKit | shared | 28.7 | 47.9 | 15/159 | 9.4% | 0 | 38 | 23.9 | 0 |
| WebKit | adaptive | 24.8 | 33.2 | 3/146 | 2.1% | 0 | 99 | 25.9 | 0 |
| WebKit | late | 17.3 | 32.1 | 13/122 | 10.7% | 0 | 99 | 23.2 | 0 |
| WebKit | late-copy | 16.4 | 24.8 | 4/117 | 3.4% | 0 | 99 | 24.6 | 0 |
| WebKit | poll | 16.2 | 24.9 | 7/118 | 5.9% | 0 | 0 | 8.7 | 0 |
| Firefox | main | 13.3 | 30.7 | 23/112 | 20.5% | 0 | 41 | 6.7 | 0 |
| Firefox | worker | 27.8 | 48.3 | 18/155 | 11.6% | 0 | 0 | 16.1 | 0 |
| Firefox | late-copy | 17.8 | 30.5 | 14/119 | 11.8% | 0 | 0 | 25.2 | 0 |
| Firefox | poll | 16.4 | 33.5 | 25/123 | 20.3% | 0 | 0 | 13.2 | 0 |

Later keyboard sampling reduced median latency for the adaptive
OffscreenCanvas path from 45.6 to 35.6 ms in Chrome and from 24.8 to
17.3 ms in WebKit. Returning the image to the page for drawing brought
the medians to 21.3 and 16.4 ms. Chrome saw fewer gaps with `late-copy`
than with `poll`. The advantage varied by engine and the observation
method itself incurs a readback cost. OffscreenCanvas remains optional.

## Fallback checks

Each control used one trial with 24 transitions. Scalar forces the
non-SIMD module on an isolated page. Ordinary uses SIMD on a page
without isolation, forcing audio messages. These short checks verify
the fallback paths and give only a rough indication of their timings.

| Browser | Mode | Median ms | p95 ms | Skipped/advanced | Skipped % | Steady underruns | Stall underruns | Resume ms | Resume underruns |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome | poll / scalar | 21.5 | 28.8 | 2/67 | 3.0% | 0 | 0 | 25.8 | 0 |
| Chrome | poll / ordinary | 22.4 | 30.5 | 6/68 | 8.8% | 0 | 0 | 27.6 | 0 |
| WebKit | poll / scalar | 13.6 | 21.8 | 0/55 | 0.0% | 0 | 0 | 8.4 | 0 |
| WebKit | poll / ordinary | 17.5 | 25.0 | 1/61 | 1.6% | 0 | 50 | 11.0 | 0 |
| Firefox | poll / scalar | 23.8 | 30.8 | 12/66 | 18.2% | 0 | 0 | 0.0 | 0 |
| Firefox | poll / ordinary | 20.0 | 29.0 | 2/65 | 3.1% | 0 | 0 | 7.0 | 0 |

## Method and coverage

- The [harness](../lab/scheduling.js) ran headless on an Apple M1 Max
  with Chrome 159.0.8154.113, Firefox 162.0 and WebKit 27.2. It used the
  [G9 batch builds](g9-results.md) unchanged, 103,645 bytes for SIMD
  and 100,837 bytes for scalar. The CSV includes the module hashes.
  These are real-time scheduling measurements on a synthetic cartridge.
  See G9 for uncapped interpreter throughput and compiler settings.
- Each fresh page ran 270 console frames and four animation callbacks
  before sampling. This gives the adaptive queue time to reach its floor.
  The two rounds reversed mode order. Chrome and WebKit ran the first
  six modes together and the two page-drawing variants in a second
  comparison. A Firefox startup failure led to explicit connection and
  reset acknowledgments. The Firefox results and all fallback trials
  include that fix. The main Chrome and WebKit timings predate it.
- A generated cartridge encodes the B button in red and a seven-bit
  frame number in green and blue on each vertical interrupt. The probe
  dispatches alternating key presses and releases at varying phases
  and reads one canvas pixel on animation callbacks. Latency ends on
  the first matching pixel. The 1,104 observations exclude physical
  input, compositor scheduling and panel scanout. Reading the pixel can
  itself delay the browser, especially with a transferred canvas.
- A jump of three serial numbers counts as two skipped pictures and
  three advanced frames. Repeats are recorded separately. The total
  advance had to agree with console progress within four frames.
  Gaps include missed samples and pictures coalesced before display.
  They do not measure lost emulation steps. The regular browser suite
  counts coalesced draws independently.
- One underrun is one worklet render quantum with missing samples after
  priming. The harness blocks the page for 160 ms once per trial and
  reads the counters after another 350 ms. It then simulates a hidden
  document for 300 ms, restores visibility, checks that the console
  stays paused for 250 ms and clicks Resume. Resume time measures the
  wait after the click completes until the displayed frame advances.
  A zero means it had already advanced. A further 350 ms covers resumed
  audio. A [separate Chrome check](../checks/scheduling-browser.js)
  navigates away and restores the page from the back/forward cache.
- Synchronous Firefox readback of a transferred canvas stalled for
  seconds. Those modes have no Firefox latency result. With readback
  disabled a smoke test advanced 120 frames in two seconds with zero
  underruns. Desktop and phone viewport checks used Chrome on the Mac.
  Physical phones, tablets, switches between real background apps and
  end-to-end controller latency remain unmeasured.
- Input recordings from the Chrome SIMD worker, scalar worker and
  stock player replayed identically on the stock, batch and scalar-batch
  interpreters for 25, 25 and 24 frames respectively.
