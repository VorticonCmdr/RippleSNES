# G16 Empty sprite groups

**G16 raised throughput by 2.67% over G15 on four Chrome replays**
with rewind enabled. The [replay counters](g16-data/full-counts.json)
found that 91.5% of the sprite groups reaching the overlay were empty.
The largest cost in the new stress test was a 1.1% slowdown on rows
where every group was occupied.

## What changed

The [scanline renderer](../core/scanline.h) processes the 256 sprite
pixels left by normal sprite evaluation. A zero pixel is transparent.
G16 tests groups of 16 bytes. SIMD uses one unaligned vector load
and `v128.any_true`. The scalar fallback copies the same bytes into
two 64-bit words and tests their union. The last possible start is 240.
The renderer skips empty groups and merges adjacent occupied groups
into one pixel loop. Even in an occupied group, individual zero pixels
stay transparent. Occupied pixels retain the
existing priority, palette, window and color math rules.

This check runs after OAM traversal and tile fetching. It leaves sprite
overflow flags, priority buffers, screen selection and state bytes
unchanged. It requires no cache or new saved state. Palette caching
and line setup from the [G15 experiments](render-results.md) remain
isolated. The default reference player is unchanged.

## Recorded playback

[Four NTSC Lemmings recordings](g16-data/chrome-full-simd.json) ran in
Chrome on Apple M1 Max. Each of four passes includes 11,700 timed frames
per player. Times below are milliseconds per frame. Throughput change
is G15 time divided by G16 time minus one.

| Recording | G15 | G16 | Throughput | Faster blocks |
| --- | ---: | ---: | ---: | ---: |
| Level 1 win | 0.7734 | 0.7468 | +3.57% | 129/140 |
| Two players | 0.7430 | 0.7250 | +2.48% | 41/56 |
| Password | 0.6733 | 0.6671 | +0.92% | 26/48 |
| Boot and title | 0.7693 | 0.7506 | +2.49% | 176/224 |
| **Frame-weighted** | 0.7575 | 0.7378 | +2.67% | 372/468 |

The mean saving was 19.7 µs per frame. The 95th percentile of
100-frame block means moved from 0.900 to 0.867 ms/frame. Boot and title
contributed 48% of measured frames. These recordings cover a single
title on desktop hardware. The comparison measures uncapped emulator
throughput. Console speed and frame delivery are unchanged.

## Sparse and dense graphics

The [graphics suite](../lab/suite.js) repeats the four G15 rendering
workloads and adds a fifth stress case. It keeps forced blank off
throughout each measured interval. The new scene uses eight opaque
32×32 sprites across each row. It keeps Layer mix's window rules,
subscreen blending, background data and scrolling.

The [separate counters](g16-data/mixed-counts.json) measure the share
of groups with no sprite pixels before priority and window checks.
The measured interval starts after warmup. A group with a single
nonzero pixel counts as occupied.

| NTSC tiles | PAL modes | Layer mix | Raster mix | Dense sprites |
| ---: | ---: | ---: | ---: | ---: |
| 99.8% | 99.8% | 62.8% | 65.0% | 0% |

Each generated program contributes two 400-frame measurements per
module and browser. The total weights all 4,000 measured frames equally.
The first four programs match the active rendering profile. The fifth
tests the cost of the check when there is nothing to skip.

| Engine and module | G15 ms | G16 ms | Throughput | Faster blocks |
| --- | ---: | ---: | ---: | ---: |
| [Chrome 159 SIMD](g16-data/chrome-mixed-simd.json) | 0.8115 | 0.7930 | +2.34% | 29/40 |
| [Firefox 162 SIMD](g16-data/firefox-mixed-simd.json) | 0.8708 | 0.8448 | +3.08% | 32/40 |
| [WebKit 27 SIMD](g16-data/webkit-mixed-simd.json) | 0.7432 | 0.7275 | +2.16% | 27/40 |
| [Chrome 159 scalar](g16-data/chrome-mixed-scalar.json) | 1.2693 | 1.2479 | +1.72% | 33/40 |
| [Firefox 162 scalar](g16-data/firefox-mixed-scalar.json) | 1.4105 | 1.3875 | +1.66% | 23/40 |
| [WebKit 27 scalar](g16-data/webkit-mixed-scalar.json) | 1.2377 | 1.2097 | +2.31% | 30/40 |

| Engine and module | NTSC tiles | PAL modes | Layer mix | Raster mix | Dense sprites |
| --- | ---: | ---: | ---: | ---: | ---: |
| Chrome 159 SIMD | +6.25% | +5.02% | +2.12% | +1.44% | -1.08% |
| Firefox 162 SIMD | +8.08% | +4.47% | +3.47% | +1.28% | +0.69% |
| WebKit 27 SIMD | +6.68% | +5.37% | +0.18% | +1.86% | -1.10% |
| Chrome 159 scalar | +4.62% | +3.18% | +1.12% | +0.71% | +0.30% |
| Firefox 162 scalar | +6.44% | +3.13% | -0.16% | +0.08% | +0.81% |
| WebKit 27 scalar | +5.29% | +4.19% | +2.14% | +1.11% | +0.29% |

With just the original four graphics cases, SIMD throughput improved
3.3% in Chrome, 3.7% in Firefox and 3.1% in WebKit. Including the
fully occupied case lowers all three averages. Dense sprites cost 1.1%
throughput in Chrome and WebKit SIMD. Chrome lost all eight dense
blocks, so there is a small, repeatable cost when no group can be
skipped. Two passes give limited precision for small differences.

### Why merge occupied groups?

We measured [two earlier implementations](g16-data/experiments.json)
in separate runs against the same G15 binaries. Processing each
occupied group in a separate loop (`groups`) lost 2.3% on dense
sprites in Chrome SIMD and 4.2% in Firefox scalar. Checking groups
only if the first pixel was transparent (`firstPixel`) reduced the
Chrome SIMD loss to 0.5%, but lost 3.1% on dense sprites in WebKit
SIMD. Merging occupied groups kept the largest observed dense
slowdown to 1.1% across all six configurations. On Firefox SIMD,
the layer mix that had slowed down in the original G15 trial gained
3.5%. We chose this balance even though the separate-loop version
was slightly faster on the full replays (+2.93%, versus +2.67%
for the merged loop). The first-pixel variant gained 2.00%.

## Verification

- Both G15 controls match the prior release byte for byte. The
  [PPU comparison](../checks/ppu.py) checked each G16 Wasm path against
  unpatched LakeSnes across all eight modes. Both matched 36,598,790
  bytes covering RGBA, sprite pixels and priorities, overflow flags
  and the winning layers and colors on both screens.
- The [sprite tests](../checks/ppu.c) cover all 65,536 occupancy
  patterns within a group, all 65,536 patterns of occupied groups on
  a line and a single nonzero pixel at each of the 256 positions.
  They seed stale priority bytes on transparent pixels.
- All 56 Node checks passed. The [pair checks](../checks/blank.js)
  compare 20 generated inputs per module, including forced blank
  transitions, multiple widths, interlace, NTSC and PAL. They compare
  frame output, PCM and saved bytes, rewind, exchange states in both
  directions and test run-ahead.
- The benchmarks compared normalized RGBA, WRAM, sample count and PCM
  at every block boundary, including warmup, and checked full saved
  states at the end of every paired run.
- Chrome, Firefox and WebKit passed the browser checks on both the
  SIMD worker and scalar main thread. Both Wasm files served on the
  local network matched the timed binaries. In a mobile-sized Chrome
  window on the host the dense sprite test saved at frame 44, rewound
  to 30 and restored to 44. Physical devices were not tested.

With WASI Clang 21.1.8, the SIMD player is 139,226 bytes (+140), or
35,501 with Brotli (+9). Scalar is 135,472 bytes (+157), or 34,546
with Brotli (+242).

## Reproduce

See the [build prerequisites](../README.md#build-and-play). Use
`npm run g16:build` for the standalone site. The following commands
use the isolated pair at `build/g16/g15` and `build/g16/site`, a native
C compiler, WASI Clang, Node and Playwright. For browsers installed
under `build/browsers`, set `export PLAYWRIGHT_BROWSERS_PATH="$PWD/build/browsers"`.

```sh
npm run g16:pair
npm run g16:check
RIPPLE_ENGINES=chrome,firefox,webkit npm run g16:browser
npm run g16:bench -- --engines chrome,firefox,webkit
npm run g16:bench -- --engines chrome,firefox,webkit --scalar
npm run render:build -- release counts
node lab/render_counts.js build/g16/chrome-mixed-simd.json
```

With a [private recording manifest](g1.md#private-inputs) the full
comparison also runs locally.

```sh
npm run g16:bench -- --manifest build/private/overall.json \
  --cases level1-win,two-player,password,boot-title --blocks all --repeats 4
node lab/render_counts.js build/g16/chrome-full-simd.json build/private/overall.json
```

The [benchmark](../lab/bench.js) uses fresh pages per repetition,
reverses module initialization on alternate runs and alternates the
timed order every 100 frames. Each case warms up for 600 frames.
Rewind history and battery checks are active, with prediction off.
Timings exclude startup, verification, worker messaging, presentation,
storage and audio delivery. The [archived reports](g16-data/) use
`stock` for G15. They omit the private input hashes in local reports.
Rerunning a configuration replaces its report under `build/g16`.
