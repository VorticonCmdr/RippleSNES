# G5 tile and composition measurements

**Use compose as the optimized comparison for G6.** It combines window
spans, active layer lists, sprite lists and a brightness table with the
G4 compact player. It won all 96 paired blocks against G4. The original
callback build remains the default reference. The [G5 guide](g5.md)
covers the build flags, tests and exact replay commands.

| Browser | Four workloads vs G4 | Private NTSC vs G4 | Four workloads vs stock |
| --- | ---: | ---: | ---: |
| Chrome 159.0.8154.113 | +23.7% | +20.3% | +45.2% |
| Firefox 162.0 | +23.7% | +19.6% | +49.5% |
| WebKit 27.2 | +23.8% | +20.5% | +48.0% |

These are throughput changes in uncapped emulation. The player still runs
at the original regional cadence. The layered program gained 42–47% over
G4, while the simple scrolling background gained 7–11%. Only one private
replay was timed, so the four-workload mean is a poor predictor for an
arbitrary game.

**Leave tile caching optional.** Compose beat the otherwise identical
cached build in 93 of 96 blocks. On the private replay, removing the cache
improved throughput by 6–10% despite a 92.75% hit rate. Revisit the cache
when a renderer can consume eight pixels per lookup.

Compose weighs 90,983 bytes, or 24,560 bytes with Brotli. That adds 2,090
bytes raw and 1,071 compressed over G4. It retains zero indirect calls.

## Repeated comparison across engines

The second run added the resolution-switching program. Each engine ran
the stock, G4 burst-compact, cached and compose builds. The first table
summarizes all four workloads. The second gives individual mean times in
milliseconds per frame and shows the incremental improvement over G4.

| Engine | Build | Instantiate first / median ms | Load median ms | Mean ms/frame | p95 | Throughput vs stock | Wins vs stock |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome | stock | 0.9 / 0.95 | 0.70 | 4.337 | 5.537 | — | — |
| Chrome | burst-compact | 0.3 / 0.30 | 0.75 | 3.692 | 4.925 | +17.5% | 32/32 |
| Chrome | cached | 0.4 / 0.35 | 0.75 | 3.171 | 3.624 | +36.8% | 32/32 |
| Chrome | compose | 0.5 / 0.95 | 0.80 | 2.986 | 3.415 | +45.2% | 32/32 |
| Firefox | stock | 8.0 / 2.50 | 0.00 | 4.787 | 6.140 | — | — |
| Firefox | burst-compact | 2.0 / 1.00 | 0.50 | 3.960 | 5.360 | +20.9% | 32/32 |
| Firefox | cached | 1.0 / 1.00 | 1.00 | 3.292 | 3.750 | +45.4% | 32/32 |
| Firefox | compose | 2.0 / 2.50 | 0.00 | 3.201 | 3.640 | +49.5% | 32/32 |
| WebKit | stock | 2.0 / 1.00 | 0.00 | 4.210 | 5.210 | — | — |
| WebKit | burst-compact | 1.0 / 1.00 | 1.00 | 3.521 | 4.550 | +19.6% | 32/32 |
| WebKit | cached | 0.0 / 0.00 | 1.00 | 2.976 | 3.330 | +41.5% | 32/32 |
| WebKit | compose | 1.0 / 1.00 | 1.00 | 2.844 | 3.180 | +48.0% | 32/32 |

| Engine | Workload | Stock | G4 | Cached | Compose | Compose vs stock | Compose vs G4 | Wins vs stock |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome | lo-tiles-ntsc | 3.735 | 3.079 | 2.947 | 2.829 | +32.0% | +8.9% | 8/8 |
| Chrome | layer-mix | 5.525 | 4.917 | 3.614 | 3.408 | +62.1% | +44.3% | 8/8 |
| Chrome | video-switch | 4.088 | 3.496 | 3.123 | 2.984 | +37.0% | +17.2% | 8/8 |
| Chrome | private-ntsc | 3.999 | 3.277 | 3.000 | 2.724 | +46.8% | +20.3% | 8/8 |
| Firefox | lo-tiles-ntsc | 4.085 | 3.210 | 3.024 | 3.000 | +36.2% | +7.0% | 8/8 |
| Firefox | layer-mix | 6.128 | 5.340 | 3.736 | 3.625 | +69.0% | +47.3% | 8/8 |
| Firefox | video-switch | 4.476 | 3.690 | 3.214 | 3.169 | +41.3% | +16.4% | 8/8 |
| Firefox | private-ntsc | 4.459 | 3.600 | 3.194 | 3.011 | +48.1% | +19.6% | 8/8 |
| WebKit | lo-tiles-ntsc | 3.656 | 2.935 | 2.744 | 2.650 | +38.0% | +10.8% | 8/8 |
| WebKit | layer-mix | 5.196 | 4.519 | 3.318 | 3.171 | +63.9% | +42.5% | 8/8 |
| WebKit | video-switch | 3.981 | 3.353 | 2.907 | 2.837 | +40.3% | +18.1% | 8/8 |
| WebKit | private-ntsc | 4.006 | 3.276 | 2.936 | 2.719 | +47.4% | +20.5% | 8/8 |

## What changed in Chrome

The first comparison used a scrolling Mode 1 background, a scene with
overlapping windows and color math, and a private NTSC replay. Each
individual option starts from the same G4 module. On the layered scene
alone, reusing window masks lowered time from 4.939 to 3.721 ms/frame.
Filtering disabled layers helped all three workloads, including a change
from 3.281 to 2.873 ms/frame on the private replay. Brightness and sprite
lists individually gave small gains of about 1% in this run.

| Build | Wasm B | Brotli B | Indirect sites | Instantiate first / median ms | Load median ms | Mean ms/frame | p95 | Throughput vs stock | Wins vs stock |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| stock | 98,351 | 22,631 | 695 | 0.9 / 0.60 | 0.65 | 4.420 | 5.543 | — | — |
| burst-compact | 88,893 | 23,489 | 0 | 0.5 / 0.40 | 0.70 | 3.766 | 4.970 | +17.4% | 24/24 |
| tiles | 89,259 | 23,649 | 0 | 0.3 / 0.30 | 0.85 | 3.816 | 4.874 | +15.8% | 24/24 |
| brightness | 89,349 | 23,869 | 0 | 0.3 / 0.35 | 0.75 | 3.725 | 4.899 | +18.7% | 24/24 |
| windows | 89,513 | 23,852 | 0 | 0.7 / 0.75 | 0.70 | 3.335 | 3.727 | +32.5% | 24/24 |
| layers | 89,070 | 23,621 | 0 | 0.3 / 0.45 | 0.70 | 3.419 | 4.541 | +29.3% | 24/24 |
| sprites | 89,525 | 23,716 | 0 | 0.4 / 0.40 | 0.70 | 3.732 | 4.899 | +18.4% | 24/24 |
| compose | 90,983 | 24,560 | 0 | 0.2 / 0.30 | 0.75 | 2.989 | 3.422 | +47.9% | 24/24 |
| cached | 91,403 | 24,781 | 0 | 0.4 / 0.65 | 0.75 | 3.186 | 3.613 | +38.7% | 24/24 |

## Tile reuse and memory

The cached probe counted lookups during frames 601–1,000, after the same
warmup used for timing. The last two rows provide additional diagnostic
coverage. A dash means no lookups at that depth.

| Workload | 2 bpp hit rate | 4 bpp | 8 bpp | Valid rows invalidated by writes |
| --- | ---: | ---: | ---: | ---: |
| lo-tiles-ntsc | 100% | 100% | — | 0 |
| layer-mix | 100% | 100% | — | 0 |
| video-switch | 100% | 100% | — | 0 |
| private-ntsc | 86.44% | 97.81% | — | 1,024 |
| hi-modes-pal | 100% | 100% | 100% | 0 |
| dma-stream | — | — | — | 0 |

The generated graphics programs reuse a small, static set of tiles. The
DMA program writes VRAM with the screen blank and never primes a row. On
the replay, millions of misses despite only 1,024 write invalidations
point to slot replacements and newly visited rows. A hit can still cost
more than extracting just the needed bits from one or two VRAM words.
The generic background path checks a tag for each qualifying pixel and
only sprite fetches consume a whole row at once. The hit rate includes
repeated pixels from a single row. See the [raw counters](g5-data/tiles.json).

Compose adds 4,444 bytes of derived state per PPU including alignment,
plus a 512-byte brightness table. Caching adds 36,864 bytes for 3,072
entries of 12 bytes, bringing derived state to 41,308 bytes. The cached
diagnostic probe alone adds another 48 bytes of counters. Neither release
adds a page of linear memory over G4 in the measured workloads.

## Correctness

The scanline driver matched 22,372,102 bytes per configuration against
unmodified LakeSnes across 7,939 lines. It checked the tile cache alone,
compose, cached and cached combined with the guarded G1 Mode 1 renderer.
The trace includes the selected main layer, both sprite buffers and both
overflow flags as well as RGBA pixels. Every tile build also checked
524,288 port writes across all three bit depths. A second native run under
AddressSanitizer passed for all four configurations. These checks establish
agreement with the reference. Independent hardware tests are still needed
to establish SNES accuracy.

Each of the nine Wasm configurations matched native LakeSnes across 312
generated frames, 600 private PAL frames, 4,118 private NTSC frames and
a 23-frame input recording exported by Chrome.
The diagnostic modules compared serialized state, video and audio. The
timed release builds also passed separate WRAM, normalized pixel, PCM
and sample count checks. The injected pixel error was reduced to a single
nonzero input at frame four. All nine releases passed the player tests.

The generated suite also passed with all applicable changes on the original
output path, and with cached plus the G1 Mode 1 renderer and event clock on
both full-size RGBA and compact output. The stock and burst-compact release
and diagnostic modules reproduced their G4 bytes. An isolated compose site
build reproduced the measured release.

In a short Chrome player test, compose ran at 50.6 PAL and 59.9 NTSC fps
at desktop size and 50.6 PAL and 59.8 NTSC fps in a phone viewport. Each
ExHiROM sample recorded 68 canvas updates after priming, zero coalesced
frames and zero audio underruns. Total canvas write time was 1.0 ms and
1.5 ms respectively. Both viewports ran on the desktop CPU. Physical
phones and tablets remain unmeasured.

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
- The [module metadata](g5-data/matrix.json), [timing samples](g5-data/timings.csv)
  and [per-workload statistics](g5-data/summary.csv) omit input paths and
  digests. The single-engine comparison is labeled `screen`. The three-engine
  repeat is labeled `final`. Compare builds within the same run.
