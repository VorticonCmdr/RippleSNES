# RippleSNES G12 versus stock LakeSnes Wasm

**G12 delivered 5.52× the throughput of the original LakeSnes Wasm
on four replays of one game in Chrome.** With rewind history and battery
change detection enabled, the gain was **5.36×**. The second benchmark
below tests how well this result generalizes across CPU, graphics, DMA
and audio workloads in three desktop browsers.

## Original game replays

We ran the archived 99,159-byte unmodified-core LakeSnes build again
alongside the [G12 release](g12.md). The four local NTSC Lemmings
recordings are the ones used in the original hardware experiments.
All three G12 paths won all 234 matched 100-frame intervals. All output
checks at block boundaries passed, including during warmup.

![Mean milliseconds per frame over time on four replays](overall-data/replays.svg)

| Chrome on Apple M1 Max | Mean ms/frame | p95 block ms/frame | Uncapped frames/s | Throughput | Time saved |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original LakeSnes | 4.704 | 5.653 | 213 | 1.00× | — |
| G12 scalar | 1.225 | 1.418 | 816 | 3.84× | 74.0% |
| G12 SIMD | 0.851 | 0.990 | 1,174 | 5.52× | 81.9% |
| G12 SIMD with rewind | 0.878 | 1.016 | 1,139 | 5.36× | 81.3% |

The scalar build already exceeds the original 3× target on these
recordings. SIMD adds another 44% throughput over scalar. Keeping
rewind history and checking battery RAM cost 0.027 ms/frame on average.
Normal NTSC play still advances at about 60.1 frames/s. The saving
is additional time available between frames, about 3.83 ms per frame
with history enabled. These rates exclude display and audio delivery.

| Replay | Timed frames per run | Stock ms | Scalar ms | SIMD ms | SIMD + rewind ms | SIMD speedup | With rewind |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Level 1 win | 3,500 | 5.032 | 1.155 | 0.862 | 0.888 | 5.84× | 5.66× |
| Two players | 1,400 | 4.750 | 1.217 | 0.837 | 0.865 | 5.68× | 5.49× |
| Password | 1,200 | 4.314 | 1.170 | 0.767 | 0.797 | 5.62× | 5.41× |
| Boot and title | 5,600 | 4.571 | 1.282 | 0.867 | 0.892 | 5.27× | 5.12× |

The main result weights each timed frame equally. Giving the four
recordings equal weight instead yields 3.87× scalar, 5.60× SIMD and
5.42× with history. The two frame-weighted runs averaged 4.705 and
4.702 ms/frame for stock, 0.852 and 0.851 for SIMD. Boot and title
accounted for 48% of timed frames. These are four paths through one
title, so they cannot establish a typical speedup across games.
[Original comparison data](overall-data/chrome-original.json)

## Mixed workload comparison

The archived wrapper accepts exactly 1 MiB and fixes audio timing to
NTSC. For this test we used [G0](g0.md), which keeps the stock LakeSnes
interpreter, rendering, clock and 512 × 480 output, adds a bounded
cartridge loader and uses the same host interface as G12. The two
projects' vendored SNES source trees matched byte for byte. The G0
module also matched the stock G9 control by SHA-256. The G12 binaries
matched the [G12 measurements](g12-results.md).

Seven generated programs cover active CPU loops, copies, continuous
DMA, tile rendering, PAL mode changes, mixed raster effects and BRR
audio. An eighth case uses the first 1,000 frames of the same Level 1
replay, so only frames 601–1,000 contribute to its timing. Every case
contributes 800 measured frames across the two runs. Equal-case and
frame-weighted results coincide.

| Browser | G0 ms | Scalar ms | SIMD ms | SIMD + rewind ms | Scalar speedup | SIMD speedup | With rewind |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome | 3.305 | 0.943 | 0.741 | 0.776 | 3.50× | 4.46× | 4.26× |
| Firefox | 3.777 | 1.099 | 0.870 | 0.890 | 3.44× | 4.34× | 4.24× |
| WebKit | 3.217 | 0.916 | 0.705 | 0.733 | 3.51× | 4.56× | 4.39× |

All three G12 paths won every paired block in each engine. Across
192 timed intervals per path, all block-end outputs matched G0.
Removing the private replay yields SIMD gains of 4.35× in Chrome,
4.27× in Firefox and 4.49× in WebKit on the seven generated cases alone.

| Browser | G0 p95 | Scalar p95 | SIMD p95 | SIMD + rewind p95 |
| --- | ---: | ---: | ---: | ---: |
| Chrome | 6.935 | 1.490 | 1.055 | 1.096 |
| Firefox | 7.700 | 1.670 | 1.170 | 1.200 |
| WebKit | 6.530 | 1.450 | 1.010 | 1.040 |

The largest gains were in video-heavy tests. In Chrome, SIMD reduced
the Mode 1 test from 0.964 to 0.558 ms/frame versus scalar. The
memory-copy loop took about 0.721 ms either way. This is consistent
with the [G7 vectorization experiments](g7-results.md). The scalar
build already includes the [bus](g3-results.md), [scanline](g6-results.md),
[clock and audio](g8-results.md) and [interpreter](g9-results.md) changes.
These measurements isolate the combined result and the incremental
SIMD effect. Individual milestone percentages used different controls
and workloads and cannot be added.

| Workload | Chrome G0 ms | Scalar ms | SIMD ms | SIMD + rewind ms | Chrome SIMD gain | Firefox SIMD gain | WebKit SIMD gain |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| private-ntsc | 4.001 | 1.211 | 0.774 | 0.802 | 5.17× | 4.76× | 5.01× |
| cpu-loop | 1.829 | 0.707 | 0.698 | 0.725 | 2.62× | 2.80× | 2.71× |
| bus-copy | 1.876 | 0.721 | 0.721 | 0.762 | 2.60× | 2.60× | 2.74× |
| dma-stream | 1.854 | 0.604 | 0.601 | 0.629 | 3.09× | 3.08× | 3.37× |
| lo-tiles-ntsc | 3.725 | 0.964 | 0.558 | 0.598 | 6.67× | 6.81× | 7.34× |
| hi-modes-pal | 4.296 | 1.054 | 0.725 | 0.771 | 5.93× | 5.86× | 6.26× |
| raster-mix | 6.942 | 1.489 | 1.059 | 1.094 | 6.56× | 6.59× | 6.48× |
| brr | 1.918 | 0.797 | 0.795 | 0.824 | 2.41× | 2.40× | 2.38× |

See the [Chrome 159.0.8154.113](overall-data/chrome.json),
[Firefox 162.0](overall-data/firefox.json) and
[WebKit 27.2](overall-data/webkit.json) data for every case, build,
run, matched block, p95 and win count. All three engines ran on the
same desktop. Physical phones and tablets were outside this comparison.

## What the timer includes

- Apple M1 Max, WASI Clang 21.1.8 at `-O3`, Node 25.6.1 driving
  Playwright. Each headless browser ran separately on blank pages.
  No ROM was served or fetched. Each comparison started from reset
  with identical controller masks and blank cartridge RAM.
- Each fresh instance warmed up for 600 frames. The
  [harness](../lab/bench.js) rotated player order every 100 frames
  and reversed initialization order on the second fresh page. The
  original comparison used all complete blocks and dropped the final
  incomplete block of each replay. It timed 23,400 frames per path.
- The [timed loop](../lab/measure.js) includes controller updates,
  emulation, generation of the framebuffer and stereo PCM. The old
  module uses two pad calls, a frame call and a PCM pull. G0 and G12
  use one call returning the sample count and expose PCM in memory.
  G12 can produce 256 × 240 pictures when the display mode allows.
  These interface and output savings count toward the total gain.
- The fourth instance runs the same SIMD binary through
  [playback](../web/playback.js) at normal speed with automatic
  history, a PCM view and a battery change check each frame. Run-ahead
  stays off. Storage, browser input polling, cross-thread transfers,
  audio playback, canvas drawing, pacing and verification are outside
  the timer. See [G10 scheduling](g10-results.md) for live-player behavior.
- After each 100-frame block, the harness compares all 128 KiB of WRAM,
  [normalized](../lab/pixels.js) 512 × 480 RGBA, sample count and the
  last frame's stereo PCM, byte for byte. This samples outputs at
  checkpoints. It cannot catch every transient error or establish
  hardware accuracy. The [smoke test](../checks/overall.js) injects
  picture and audio errors and checks that the harness rejects them.
- Speedup divides stock mean time by candidate mean time. Time saved
  uses the drop in mean time relative to stock. The p95 is the
  nearest-rank 95th percentile of 100-frame means. A win requires a
  strictly lower time in the same run, case and block. The published
  JSON files retain module hashes and block timings and omit ROM and
  input digests.

## Startup and footprint

| Player | Wasm bytes | Brotli bytes | Peak observed Wasm memory | Compile / instantiate / load, median ms |
| --- | ---: | ---: | ---: | ---: |
| Original | 99,159 | 23,063 | 5.25 MiB | 0.90 / 0.10 / 0.90 |
| G0 | 98,351 | 22,631 | 12.25 MiB | 0.85 / 0.10 / 0.60 |
| G12 scalar | 133,533 | 33,882 | 12.31 MiB | 0.45 / 0.00 / 1.00 |
| G12 SIMD | 136,341 | 34,967 | 12.31 MiB | 0.30 / 0.10 / 0.80 |

The SIMD module adds 11,904 Brotli bytes over the archived player.
Most of the linear memory difference comes from the input buffer
growing from 1 MiB to 8 MiB plus a copier header. History holds
up to 16 snapshots in JavaScript, about 19.6 MiB without cartridge
RAM. It uses the same SIMD binary. On the smaller generated programs,
the rewind instance grew its linear memory by 960 KiB. On the 1 MiB
replays it needed no growth after loading. The harness refreshes its
views after memory growth. The table excludes browser and JavaScript
memory.

These Chrome observations use the original comparison except for G0,
which uses the mixed inputs. Load time includes the cartridge copy.
Memory is the maximum observed linear memory at load and completion.
Compilation starts with decoded bytes in an already running browser.
Caching, timer rounding and later optimization limit conclusions about
cold startup. None of these times contributes to the speedups.

## Reproduce

Use the [build prerequisites](../README.md#build-and-play), Node,
Playwright and installed browser engines. The comparison build writes
to `build/overall/` and leaves the served player alone.

```sh
npm run overall:build
npm run overall:check
npm run overall:bench -- --engines chrome,firefox,webkit
```

This runs the seven generated programs. To include a private recording,
use the [local G1 manifest format](g1.md#private-inputs) and select it
by ID. The mixed sample here used the following arguments.

```sh
npm run overall:bench -- --engines chrome,firefox,webkit \
  --manifest build/private/manifest.json \
  --cases private-ntsc,cpu-loop,bus-copy,dma-stream,lo-tiles-ntsc,hi-modes-pal,raster-mix,brr
```

For the first comparison, supply the archived stock binary and four
1 MiB NTSC LoROM recordings in a local manifest. The original Wasm
SHA-256 was `53fd73ec98dc3634ccf11026c6c74b876b00181ea3d43ffe48fa5d7eec5bd573`.
The original wrapper has a different interface and cannot substitute
for G0 on arbitrary cartridges.

```sh
npm run overall:bench -- \
  --original ../build/benchmark/stock/site/player.wasm \
  --manifest build/private/overall.json \
  --cases level1-win,two-player,password,boot-title --blocks all
```

Reports land in `build/overall/<engine>.json` or
`build/overall/<engine>-original.json`. Check the input hashes in the
local files before comparing runs. The default is two repetitions of
four timed blocks each. Every input needs 600 warmup frames plus the
requested timed frames.
