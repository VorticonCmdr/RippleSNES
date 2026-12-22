# G19 Mapped CPU reads

**G19 improved throughput over G18 by 3.31% with SIMD and 2.11%
with the scalar fallback** on four Chrome recordings. Both saved
about 23 µs per emulated frame with rewind enabled. The mixed suite
improved in both passes on all three desktop engines. The largest
gains came from programs that keep the CPU busy.

[Compare results by workload and browser](g19-data/comparison.html) ·
[CPU read profile](read-profile.md) · [G18 results](g18-results.md)

## What ships

The [G19 patch](../patches/g19-mapped-read.patch) routes CPU reads
through a [mapped read helper](../core/mapped_read.h) in both Wasm
modules. It uses the same [8 KiB page descriptor](../core/bus_map.h)
for the access length and the byte. The CPU reads three adjacent
DMA request bytes in one load and masks off the unrelated channel
mask. Compile-time checks verify their layout. The [G18 profile](read-profile.md)
found that 94.96% of reads on the recordings and 93.01% on the
mixed suite qualified for the shortcut.

- Direct ROM and RAM pages take six or eight master cycles, depending
  on the address and FastROM setting. The existing [short clock advance](../core/quiet_clock.h)
  preserves the order of the APU additions and the controller timer
  updates. The byte is fetched after advancing time and updates open bus.
- Unmapped addresses, mixed I/O pages, pending DMA or HDMA, DRAM
  refresh and hardware event crossings use G18's full read path.
  An invalidated event boundary also forces this path. DMA can change
  the byte before the CPU sees it, even during an opcode fetch.
- Landing exactly on a cached event leaves its tick for the next
  access. Reaching H=536 from below incurs refresh immediately.
  The guard uses unsigned subtraction so it stops checking for
  refresh once the starting position has reached 536.

The change adds no state or imports and preserves version 3 saves.
CPU writes, DMA transfers and both renderers retain G18 behavior,
including the scalar renderer inherited from G17. The default
reference build is unchanged.

| Wasm module | G18 bytes | G19 bytes | Change | G19 Brotli | Brotli change |
| --- | ---: | ---: | ---: | ---: | ---: |
| SIMD | 139,387 | 139,748 | +361 | 35,673 | +82 |
| Scalar | 135,653 | 136,014 | +361 | 34,599 | −22 |

## Chrome recordings

| Module | G18 ms | G19 ms | Throughput | Faster blocks | G18 p95 | G19 p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [SIMD](g19-data/chrome-full-simd.json) | 0.7162 | 0.6932 | +3.31% | 432/468 | 0.842 | 0.810 |
| [Scalar](g19-data/chrome-full-scalar.json) | 1.1011 | 1.0784 | +2.11% | 201/234 | 1.289 | 1.258 |

| Recording | G18 SIMD | G19 SIMD | Gain | G18 scalar | G19 scalar | Gain |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Level 1 win | 0.7236 | 0.7013 | +3.19% | 1.0325 | 1.0113 | +2.10% |
| Two players | 0.7014 | 0.6823 | +2.81% | 1.0901 | 1.0684 | +2.04% |
| Password | 0.6479 | 0.6297 | +2.88% | 1.0619 | 1.0418 | +1.92% |
| Boot and title | 0.7298 | 0.7045 | +3.60% | 1.1551 | 1.1306 | +2.16% |

The SIMD runs gained 2.94%, 3.43%, 3.41% and 3.47%. The scalar
runs gained 2.02% and 2.19%. Each timed frame counts equally, so
boot and title account for 48% of the result. The four recordings
are all from NTSC Lemmings. Uncapped emulation throughput measures
the processing time available between frames. Playback still follows
the console clock.

## Mixed workloads

The same eight cases as the [G18 comparison](overall-g18.md) cover
a Level 1 excerpt, an active CPU loop, memory copies, continuous DMA,
NTSC tiles, PAL mode changes, raster effects and BRR audio. Each case
contributes 800 timed frames per browser and path.

| Browser and module | G18 ms | G19 ms | Throughput | Faster blocks | Pass 1 | Pass 2 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Chrome SIMD](g19-data/chrome-mixed-simd.json) | 0.6161 | 0.6085 | +1.25% | 43/64 | +0.44% | +2.07% |
| [Firefox SIMD](g19-data/firefox-mixed-simd.json) | 0.7117 | 0.6891 | +3.29% | 41/64 | +3.13% | +3.45% |
| [WebKit SIMD](g19-data/webkit-mixed-simd.json) | 0.5770 | 0.5633 | +2.44% | 36/64 | +2.39% | +2.49% |
| [Chrome scalar](g19-data/chrome-mixed-scalar.json) | 0.8330 | 0.8242 | +1.07% | 45/64 | +0.49% | +1.65% |
| [Firefox scalar](g19-data/firefox-mixed-scalar.json) | 0.9492 | 0.9259 | +2.51% | 43/64 | +2.02% | +3.01% |
| [WebKit scalar](g19-data/webkit-mixed-scalar.json) | 0.8011 | 0.7881 | +1.65% | 40/64 | +1.51% | +1.78% |

| Throughput vs G18 | Chrome SIMD | Firefox SIMD | WebKit SIMD | Chrome scalar | Firefox scalar | WebKit scalar |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Level 1 excerpt | +2.38% | +4.92% | +6.40% | +2.40% | +3.75% | +3.09% |
| CPU loop | +4.22% | +8.59% | +2.13% | +3.20% | +5.88% | +2.98% |
| Memory copy | +3.38% | +13.30% | +5.01% | +3.68% | +9.31% | +6.10% |
| DMA stream | −0.27% | −0.44% | −0.58% | +0.21% | +0.00% | +0.00% |
| NTSC tiles | +0.02% | +0.44% | +0.00% | −0.17% | +0.72% | −0.40% |
| PAL modes | −1.22% | −4.02% | −1.36% | −0.91% | −0.75% | −0.74% |
| Raster mix | +0.04% | +0.78% | +1.02% | −0.18% | +0.46% | +0.09% |
| BRR audio | +3.71% | +7.20% | +8.01% | +4.61% | +7.37% | +7.93% |

The CPU loop and memory copy improved on both modules in all three
engines. The [read counters](read-profile.md) measured 41,611 CPU
reads per frame on memory copy, compared with 69 on PAL modes. The
mixed suite gives each case only eight blocks. Longer runs are useful
for investigating surprising results, particularly on graphics tests
where reads account for very little execution time.

### PAL mode changes

All three browsers ran six additional passes of the PAL modes case
on each module. These repeats contribute 2,400 timed frames per
comparison and are separate from the mixed suite.

| Browser and module | G18 ms | G19 ms | Throughput | Faster blocks | Faster passes |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Chrome SIMD](g19-data/chrome-mixed-simd-pal.json) | 0.7041 | 0.6928 | +1.63% | 19/24 | 6/6 |
| [Firefox SIMD](g19-data/firefox-mixed-simd-pal.json) | 0.7483 | 0.7504 | −0.28% | 10/24 | 2/6 |
| [WebKit SIMD](g19-data/webkit-mixed-simd-pal.json) | 0.6371 | 0.6388 | −0.26% | 9/24 | 3/6 |
| [Chrome scalar](g19-data/chrome-mixed-scalar-pal.json) | 1.0345 | 1.0402 | −0.55% | 10/24 | 1/6 |
| [Firefox scalar](g19-data/firefox-mixed-scalar-pal.json) | 1.1496 | 1.1504 | −0.07% | 10/24 | 2/6 |
| [WebKit scalar](g19-data/webkit-mixed-scalar-pal.json) | 0.9996 | 0.9992 | +0.04% | 11/24 | 3/6 |

The initial 4.02% Firefox SIMD loss fell to 0.28% on the repeat.
WebKit SIMD went from a 1.36% loss to 0.26%. Chrome scalar remained
slightly slower, losing five of six passes and 0.55% overall on this
case. The shortcut ships on both modules because all replay averages
and both passes of each mixed suite improved. Expect little benefit
for programs that spend most of their time waiting for interrupts.

## Verification

- The G18 controls matched the previous release. The G19 SIMD module
  matched the [mapped read experiment](read-data/chrome-full-mapped.json)
  byte for byte. Rebuilding the standalone site in a temporary directory
  reproduced every file in the paired G19 site.
- The [native CPU tests](../checks/shortcuts.c) matched 38,103,764 bytes
  across 443,366 timestamped operations. They compare CPU state,
  data, open bus, pending requests, interrupt state, clock position and
  the exact floating-point APU accumulator. The G19 tests sweep even
  positions along an ordinary scanline for both read speeds and regions,
  exercise each DMA request byte and check a transfer that rewrites the
  requested WRAM byte. They verify the six/eight-cycle invariant on all
  directly readable pages across the four supported mappers.
- All 102 G19 Node tests passed. They cover rendering, WRAM,
  uninterrupted BRR audio, cartridge switching, saved state exchange
  between releases, rewind and prediction. Chrome, Firefox and WebKit
  passed the SIMD worker and scalar main-thread browser checks.
  Physical phones and tablets were outside this comparison.
- The [benchmarks](../lab/bench.js) ran sequentially under Playwright
  on an Apple M1 Max with Chrome 159, Firefox 162 and WebKit 27.2.
  Each fresh instance warmed up for 600 frames. The harness reversed
  initialization order on alternate passes and alternated timing order
  every 100 frames. Rewind snapshots and battery checks were enabled,
  prediction was off. Startup, verification, worker transfers, storage,
  display and audio delivery were outside the timer.
- The [harness](../lab/measure.js) compared WRAM, normalized RGBA,
  sample count and the last frame's stereo PCM after every block,
  including warmup, and serialized state at the end. Every checkpoint
  matched. These checks can miss transient errors. The timings are
  milliseconds per frame, p95 is over block means, and throughput
  change is G18 mean divided by G19 mean minus one.

## Reproduce

See the [build prerequisites](../README.md#build-and-play). Run
`npm run g19:build` for the standalone site. The commands below use
`build/g19/g18` and `build/g19/site` for isolated comparison and require
a native C compiler, Node, Playwright and installed browser engines.
For project-local browsers set
`export PLAYWRIGHT_BROWSERS_PATH="$PWD/build/browsers"`.

```sh
npm run g19:pair
npm run g19:check
RIPPLE_ENGINES=chrome,firefox,webkit npm run g19:browser
npm run g19:bench -- --engines chrome,firefox,webkit
npm run g19:bench -- --scalar --engines chrome,firefox,webkit
npm run g19:bench -- --engines chrome,firefox,webkit --cases hi-modes-pal --repeats 6 --tag pal
npm run g19:bench -- --scalar --engines chrome,firefox,webkit --cases hi-modes-pal --repeats 6 --tag pal
```

The default comparison uses seven generated cases. For the measured
eight-case suite and the recordings, use [local manifests](g1.md#private-inputs)
and the following Bash commands.

```bash
mixed=(--engines chrome,firefox,webkit --manifest build/private/manifest.json
  --cases private-ntsc,cpu-loop,bus-copy,dma-stream,lo-tiles-ntsc,hi-modes-pal,raster-mix,brr)
full=(--manifest build/private/overall.json --cases level1-win,two-player,password,boot-title --blocks all)
npm run g19:bench -- "${full[@]}" --repeats 4
npm run g19:bench -- --scalar "${full[@]}" --repeats 2
npm run g19:bench -- "${mixed[@]}"
npm run g19:bench -- --scalar "${mixed[@]}"
```

The [archived reports](g19-data/) call the G18 control `stock`.
They retain module hashes and block timings. Cartridge and controller
hashes were checked against the local G18 measurements and excluded
from the archive. Use `--tag` to keep targeted runs separate.
