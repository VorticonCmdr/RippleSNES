# G6 scanline measurements

**Carry hybrid into G7 as the optimized comparison.** It won all 96
matched blocks against G5 compose across Chrome, Firefox and WebKit.
On the four workloads its uncapped throughput was **2.49–2.60× stock**.
Keep the original callback interpreter as the default. The
[G6 guide](g6.md) covers the mode groups, fallback and replay commands.

| Engine | Hybrid vs G5 | Private NTSC vs G5 | Hybrid vs stock | Hybrid vs all |
| --- | ---: | ---: | ---: | ---: |
| Chrome 159.0.8154.113 | +67.9% | +61.0% | +149.2% | +1.1% |
| Firefox 162.0 | +69.5% | +60.3% | +160.4% | +1.2% |
| WebKit 27.2 | +68.4% | +67.7% | +154.9% | +3.1% |

Only the private column refers to a single replay. The other columns
use three generated graphics workloads and that same replay. The
graphics-heavy cases favor rendering improvements. These numbers cannot
predict gains in CPU-heavy or sound-heavy games.

Most of the gain comes from rendering whole lines. Hybrid's shorter
Mode 1 loop gave a further 1.8–5.2% over the general scanline path on
the private replay and 3.0–5.9% on resolution changes. On the raster
stress test it cost 0.3–2.0%. The optional row cache was competitive on
the generated tile sets, especially in WebKit. It lost to hybrid in all
24 private replay blocks. Keep it optional.

Hybrid is 97,525 bytes raw and 26,754 bytes with Brotli. Relative to G5
that adds 6,542 bytes raw and 2,194 compressed. The general eight-mode
build is 845 bytes smaller raw. Neither requires additional persistent
PPU state. The two 256-sample rows occupy 2 KiB on the stack.

## Repeated comparison across engines

The second run added a PAL program that cycles through all modes, the
resolution-switching program and the hybrid build. The first table
summarizes all four workloads. The second gives individual mean times in
milliseconds per frame and shows the incremental improvement over G5.

| Engine | Build | Instantiate first / median ms | Load median ms | Mean ms/frame | p95 | Throughput vs stock | Wins vs stock |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome | stock | 1.0 / 0.90 | 0.70 | 4.836 | 6.990 | — | — |
| Chrome | compose | 0.5 / 0.50 | 0.80 | 3.259 | 4.084 | +48.4% | 32/32 |
| Chrome | row-cache | 0.4 / 0.45 | 0.75 | 1.969 | 2.247 | +145.6% | 32/32 |
| Chrome | all | 0.4 / 0.40 | 0.70 | 1.961 | 2.255 | +146.6% | 32/32 |
| Chrome | hybrid | 0.8 / 0.95 | 0.80 | 1.941 | 2.305 | +149.2% | 32/32 |
| Firefox | stock | 3.0 / 2.50 | 0.00 | 5.346 | 7.750 | — | — |
| Firefox | compose | 1.0 / 1.00 | 0.00 | 3.480 | 4.360 | +53.6% | 32/32 |
| Firefox | row-cache | 1.0 / 1.00 | 1.00 | 2.083 | 2.420 | +156.6% | 32/32 |
| Firefox | all | 3.0 / 1.50 | 0.00 | 2.077 | 2.410 | +157.4% | 32/32 |
| Firefox | hybrid | 2.0 / 2.50 | 0.00 | 2.053 | 2.430 | +160.4% | 32/32 |
| WebKit | stock | 1.0 / 1.00 | 0.50 | 4.689 | 6.640 | — | — |
| WebKit | compose | 1.0 / 1.00 | 0.50 | 3.097 | 3.770 | +51.4% | 32/32 |
| WebKit | row-cache | 0.0 / 0.50 | 1.00 | 1.855 | 2.150 | +152.8% | 32/32 |
| WebKit | all | 1.0 / 1.00 | 1.00 | 1.896 | 2.140 | +147.3% | 32/32 |
| WebKit | hybrid | 1.0 / 1.00 | 1.00 | 1.839 | 2.180 | +154.9% | 32/32 |

| Engine | Workload | Stock | G5 | Row-cache | All | Hybrid | Hybrid vs stock | Hybrid vs G5 | Wins vs stock |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome | hi-modes-pal | 4.304 | 3.246 | 2.025 | 2.022 | 2.015 | +113.6% | +61.1% | 8/8 |
| Chrome | raster-mix | 6.955 | 4.069 | 2.240 | 2.248 | 2.294 | +203.2% | +77.4% | 8/8 |
| Chrome | video-switch | 4.087 | 2.988 | 1.809 | 1.826 | 1.758 | +132.5% | +70.0% | 8/8 |
| Chrome | private-ntsc | 3.996 | 2.731 | 1.802 | 1.749 | 1.696 | +135.6% | +61.0% | 8/8 |
| Firefox | hi-modes-pal | 4.690 | 3.370 | 2.034 | 2.060 | 2.047 | +129.1% | +64.6% | 8/8 |
| Firefox | raster-mix | 7.706 | 4.336 | 2.408 | 2.394 | 2.401 | +220.9% | +80.6% | 8/8 |
| Firefox | video-switch | 4.496 | 3.194 | 1.906 | 1.935 | 1.879 | +139.3% | +70.0% | 8/8 |
| Firefox | private-ntsc | 4.490 | 3.021 | 1.985 | 1.919 | 1.885 | +138.2% | +60.3% | 8/8 |
| WebKit | hi-modes-pal | 4.175 | 3.049 | 1.836 | 1.954 | 1.886 | +121.3% | +61.6% | 8/8 |
| WebKit | raster-mix | 6.534 | 3.739 | 2.136 | 2.127 | 2.152 | +203.5% | +73.7% | 8/8 |
| WebKit | video-switch | 4.050 | 2.865 | 1.684 | 1.788 | 1.688 | +140.0% | +69.8% | 8/8 |
| WebKit | private-ntsc | 3.997 | 2.736 | 1.764 | 1.716 | 1.631 | +145.1% | +67.7% | 8/8 |

## How much each group added

The first Chrome run compared eight builds before hybrid was added. On
the raster program, the G1 Mode 1 guard had little effect. The cumulative
stages lowered the G5 mean of 4.080 ms/frame to 3.568 for Modes 0–1,
2.744 through Mode 4, 2.365 through Mode 6 and 2.251 for all eight modes.
The relative gains depend on how often each program uses those modes.

The private replay told a different story. The original Mode 1 guard
took 1.619 ms/frame, while the general eight-mode renderer took 1.758.
That motivated a separate hybrid build for the second run. It chooses
the shorter decoder per eligible Mode 1 background, even alongside
another layer using large tiles or mosaic.

| Build | Wasm B | Brotli B | Indirect sites | Instantiate first / median ms | Load median ms | Mean ms/frame | p95 | Throughput vs stock | Wins vs stock |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| stock | 98,351 | 22,631 | 695 | 1.1 / 0.70 | 0.75 | 5.507 | 7.096 | — | — |
| compose | 90,983 | 24,560 | 0 | 0.4 / 0.40 | 0.85 | 3.408 | 4.157 | +61.6% | 16/16 |
| guarded | 93,426 | 25,388 | 0 | 0.5 / 0.60 | 0.75 | 2.845 | 4.088 | +93.6% | 16/16 |
| basic | 94,528 | 25,830 | 0 | 0.5 / 0.50 | 0.95 | 2.658 | 3.583 | +107.2% | 16/16 |
| offset | 94,965 | 25,942 | 0 | 0.6 / 0.45 | 0.90 | 2.249 | 2.764 | +144.9% | 16/16 |
| hires | 95,053 | 25,950 | 0 | 0.4 / 0.60 | 0.85 | 2.062 | 2.380 | +167.1% | 16/16 |
| all | 96,680 | 26,546 | 0 | 0.4 / 0.35 | 0.90 | 2.004 | 2.256 | +174.8% | 16/16 |
| row-cache | 96,792 | 26,536 | 0 | 0.4 / 0.65 | 0.95 | 2.013 | 2.251 | +173.6% | 16/16 |

## What happened to tile caching

The optional 36 KiB cache now serves tile spans and mosaic groups. On the
private replay, lookups fell from 38,205,456 in G5 to 5,299,264 in G6.
The hit rate fell from 92.75% to 41.23%. Many G5 hits were successive
pixels of one row, which the scanline renderer already handles together.
The scanline path can also fetch a lower-priority row even when another
layer eventually covers it.

| Workload | G6 lookups | Hit rate |
| --- | ---: | ---: |
| hi-modes-pal | 6,977,856 | 100% |
| raster-mix | 10,967,900 | 100% |
| video-switch | 8,855,600 | 100% |
| private-ntsc | 5,299,264 | 41.23% |

The [G6 counters](g6-data/tiles.json) and [G5 counters](g5-data/tiles.json)
cover frames 601–1,000 in separate diagnostic runs. Both include sprite
slivers. Mode 7 backgrounds use a different memory layout and bypass
the cache. The three generated graphics programs reuse small static
tile sets.

## Verification

The native tests captured the selected layer and unblended color for
each main and observable sub pixel, as well as sprite priorities, overflow
flags and final RGBA. Each of six configurations matched 36,598,790 bytes
from the unpatched reference on 7,939 lines under AddressSanitizer.
The driver also checked dispatch per line, so a build that always fell
back would fail even if all its output matched.

| Configuration | Scanline path | Visible fallback | Forced blank |
| --- | ---: | ---: | ---: |
| basic | 2,801 | 5,010 | 128 |
| offset | 5,411 | 2,400 | 128 |
| hires | 7,039 | 772 | 128 |
| all, hybrid, row-cache (each) | 7,811 | 0 | 128 |

The full paths processed 920, 1,881, 851, 958, 801, 797, 831 and 772
lines respectively in Modes 0 through 7. These tests check compatibility
with LakeSnes. Its existing assumptions about offset-per-tile, mosaic and
color math remain subject to independent hardware verification.

All nine Wasm builds matched native LakeSnes across 360 generated frames,
a 24-frame browser recording, 600 private PAL frames and 4,118 private
NTSC frames. Diagnostics
checked serialized state, normalized pixels, PCM and sample counts.
Releases independently checked WRAM, normalized pixels, PCM and sample
counts. The deliberate pixel error reduced to one input on frame four.
All nine releases also passed the player tests.

The G1 Mode 1 and Mode 1 plus event clock modules reproduced their
previous release and diagnostic bytes, as did stock and G5 compose.
The generated suite passed with those G1 paths, with hybrid on the
original output path without G5 flags, and with hybrid, row caching
and the event clock on both RGBA and compact output. Separate site
builds reproduced the measured all and hybrid modules.

### Live Chrome player

Two runs used the hybrid module and a third used G5 compose as a control.
PAL and NTSC rates are emulated frames per second. The last three columns
cover a short NTSC ExHiROM sample after priming.

| Build | Viewport | PAL | NTSC | Canvas updates | Coalesced frames | Total canvas ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Hybrid 1 | Desktop | 50.6 | 60.2 | 68 | 0 | 2.0 |
| Hybrid 1 | Phone | 50.5 | 59.5 | 63 | 5 | 1.5 |
| Hybrid 2 | Desktop | 50.8 | 59.6 | 60 | 8 | 1.7 |
| Hybrid 2 | Phone | 50.6 | 60.2 | 60 | 8 | 1.3 |
| G5 | Desktop | 50.7 | 59.7 | 66 | 2 | 1.9 |
| G5 | Phone | 50.8 | 59.8 | 68 | 0 | 1.7 |

All six samples recorded zero audio underruns. Both builds sometimes
presented only the latest of several emulated frames. The short runs
varied too much to attribute the difference to the renderer. The phone
viewport used a desktop CPU. Physical mobile devices remain unmeasured.

## How to read the measurements

- Apple M1 Max, WASI Clang 21.1.8. Each release was instantiated from
  decoded bytes in a fresh page twice, with the module order reversed on
  the second pass. These are first and median instantiation times in a
  running browser. Timer rounding and compiler caching can affect them.
  Load time includes cartridge copy and console initialization. Network
  transfer, browser launch and first paint are outside these measurements.
- Start at reset, discard 600 frames, rotate execution order each 100
  frames and time four blocks per run. Each program contributes 800 timed
  frames per build, so equal-program and frame-weighted means agree.
  Compare WRAM, normalized pixels, PCM and sample count at block boundaries
  outside the timer. The timed work includes RGBA and audio production.
  Presentation and audio playback are measured separately in the player.
- Throughput gain equals the comparison mean divided by the candidate mean
  minus one. Wins count strictly faster matched blocks. The p95 is the
  nearest rank of 100-frame block means. A per-workload p95 is the slowest
  of eight blocks. Small differences may reflect timing noise.
- Peak observed Wasm linear memory after loading was 12,845,056 bytes for
  stock and 12,910,592 bytes for the compact variants. Browser and JIT
  allocations were outside the measurement. Brotli uses Node defaults.
  Indirect sites count static Wasm instructions from llvm-objdump.
- The [module metadata](g6-data/matrix.json), [timing samples](g6-data/timings.csv)
  and [per-workload statistics](g6-data/summary.csv) omit input paths and
  digests. The single-engine comparison is labeled `screen`. The three-engine
  repeat is labeled `final`. Compare builds within the same run.
