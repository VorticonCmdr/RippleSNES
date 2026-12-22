# G7 Wasm SIMD measurements

**Use full SIMD with G6 hybrid as its scalar fallback.** The explicit
build improved uncapped throughput by **28–30%** over scalar hybrid in
the five-workload desktop comparison. Automatic vectorization alone
gave 0.3–1.7%. The [G7 guide](g7.md) describes the opt-in paired site.
The default build stays scalar.

| Browser | Auto vs G6 | Full vs G6 | Full vs stock | Full vs G6 on private NTSC | Wins vs G6 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Chrome 159.0.8154.113 | +1.7% | +28.2% | +214.6% | +36.0% | 39/40 |
| Firefox 162.0 | +0.3% | +28.8% | +232.3% | +37.6% | 35/40 |
| WebKit 27.2 | +0.3% | +30.2% | +226.6% | +39.5% | 33/40 |

Full beat scalar hybrid on all 96 paired graphics and private replay
blocks. The echo-only workload accounted for all 13 losses, ranging
from a 1.8% slowdown in WebKit to a 1.5% gain in Chrome. Treat the DSP
change as experimental. Use scalar hybrid as a second control when
evaluating future audio work. One timed private game and four generated
programs cannot predict gains across the whole cartridge library.

Full weighs 100,333 bytes, or 27,737 bytes with Brotli. That adds 2,808
raw bytes and 983 compressed bytes over G6. Hosting the fallback requires
a second file. Normal startup fetches only the selected module.

## Repeated comparison across engines

The second run added the raster and resolution-switching programs. The
first table gives the five-workload results. The second gives individual
mean times in milliseconds per frame, with gains over stock and G6 hybrid.

| Engine | Build | Instantiate first / median ms | Load median ms | Mean ms/frame | p95 | Throughput vs stock | Wins vs stock |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome | stock | 1.1 / 0.80 | 0.70 | 4.474 | 6.976 | — | — |
| Chrome | hybrid | 0.3 / 0.35 | 0.80 | 1.824 | 2.297 | +145.3% | 40/40 |
| Chrome | auto | 0.4 / 0.35 | 0.70 | 1.794 | 2.238 | +149.4% | 40/40 |
| Chrome | full | 0.6 / 1.00 | 0.70 | 1.422 | 1.809 | +214.6% | 40/40 |
| Firefox | stock | 4.0 / 2.50 | 0.00 | 4.970 | 7.730 | — | — |
| Firefox | hybrid | 1.0 / 1.50 | 0.00 | 1.925 | 2.430 | +158.1% | 40/40 |
| Firefox | auto | 1.0 / 1.00 | 0.50 | 1.920 | 2.390 | +158.9% | 40/40 |
| Firefox | full | 1.0 / 1.50 | 1.00 | 1.496 | 1.900 | +232.3% | 40/40 |
| WebKit | stock | 2.0 / 1.00 | 0.50 | 4.291 | 6.460 | — | — |
| WebKit | hybrid | 1.0 / 0.00 | 1.00 | 1.711 | 2.130 | +150.8% | 40/40 |
| WebKit | auto | 1.0 / 1.00 | 1.00 | 1.706 | 2.120 | +151.5% | 40/40 |
| WebKit | full | 3.0 / 1.00 | 1.00 | 1.314 | 1.670 | +226.6% | 40/40 |

| Engine | Workload | Stock | G6 | Auto | Full | Full vs stock | Full vs G6 | Wins vs stock |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome | layer-mix | 5.516 | 2.179 | 2.110 | 1.489 | +270.5% | +46.4% | 8/8 |
| Chrome | raster-mix | 6.962 | 2.295 | 2.233 | 1.805 | +285.8% | +27.1% | 8/8 |
| Chrome | video-switch | 4.087 | 1.768 | 1.750 | 1.406 | +190.7% | +25.7% | 8/8 |
| Chrome | echo | 1.805 | 1.181 | 1.182 | 1.163 | +55.2% | +1.5% | 8/8 |
| Chrome | private-ntsc | 3.999 | 1.698 | 1.695 | 1.248 | +220.3% | +36.0% | 8/8 |
| Firefox | layer-mix | 6.116 | 2.241 | 2.268 | 1.525 | +301.1% | +47.0% | 8/8 |
| Firefox | raster-mix | 7.698 | 2.397 | 2.377 | 1.895 | +306.2% | +26.5% | 8/8 |
| Firefox | video-switch | 4.469 | 1.873 | 1.846 | 1.451 | +207.9% | +29.0% | 8/8 |
| Firefox | echo | 2.121 | 1.258 | 1.250 | 1.255 | +69.0% | +0.2% | 8/8 |
| Firefox | private-ntsc | 4.445 | 1.859 | 1.858 | 1.351 | +229.0% | +37.6% | 8/8 |
| WebKit | layer-mix | 5.224 | 2.042 | 2.017 | 1.354 | +285.9% | +50.9% | 8/8 |
| WebKit | raster-mix | 6.450 | 2.121 | 2.107 | 1.666 | +287.1% | +27.3% | 8/8 |
| WebKit | video-switch | 3.976 | 1.669 | 1.675 | 1.275 | +211.9% | +30.9% | 8/8 |
| WebKit | echo | 1.774 | 1.069 | 1.094 | 1.089 | +62.9% | -1.8% | 8/8 |
| WebKit | private-ntsc | 4.029 | 1.652 | 1.635 | 1.185 | +240.0% | +39.5% | 8/8 |

## Comparing individual changes in Chrome

The first run included the layered scene, echo-only sound and private
NTSC replay. All vector builds use the same SIMD compiler target. On
the layered scene, the scalar hybrid took 2.147 ms/frame, automatic
vectorization took 2.117, the combined tile path took 1.772, vector
blending and conversion took 1.809, and the full build took 1.485.
Decoding alone left a scalar handoff and gave little improvement.

On the private replay, conversion alone lowered time from 1.692 to
1.427 ms/frame. Full SIMD reduced it to 1.241. Echo filtering alone
showed no clear improvement on the dedicated sound workload, at
1.176 ms/frame versus 1.175 for scalar hybrid and 1.182 for auto.
The strongest evidence supports the graphics changes.

| Build | Wasm B | Brotli B | SIMD ops | Instantiate first / median ms | Load median ms | Mean ms/frame | p95 | Throughput vs stock | Wins vs stock |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| stock | 98,351 | 22,631 | 0 | 0.9 / 0.70 | 0.70 | 3.774 | 5.538 | — | — |
| hybrid | 97,525 | 26,754 | 0 | 0.3 / 0.35 | 0.70 | 1.671 | 2.177 | +125.8% | 24/24 |
| auto | 98,816 | 27,240 | 155 | 0.5 / 0.35 | 0.75 | 1.668 | 2.120 | +126.2% | 24/24 |
| decode | 100,500 | 27,526 | 193 | 0.5 / 0.40 | 0.65 | 1.675 | 2.133 | +125.3% | 24/24 |
| masks | 99,882 | 27,500 | 213 | 0.7 / 0.40 | 0.65 | 1.586 | 1.989 | +138.0% | 24/24 |
| tiles | 99,993 | 27,486 | 301 | 0.4 / 0.55 | 0.65 | 1.484 | 1.777 | +154.2% | 24/24 |
| convert | 98,954 | 27,540 | 250 | 0.3 / 0.55 | 0.80 | 1.565 | 2.096 | +141.2% | 24/24 |
| blend | 99,305 | 27,556 | 282 | 0.4 / 0.40 | 0.70 | 1.471 | 1.812 | +156.5% | 24/24 |
| echo | 98,667 | 27,196 | 187 | 0.3 / 0.30 | 0.75 | 1.658 | 2.099 | +127.7% | 24/24 |
| full | 100,333 | 27,737 | 460 | 0.4 / 0.85 | 0.75 | 1.295 | 1.498 | +191.5% | 24/24 |

## Android WebView comparison

The standalone benchmark ran inside Android 15 WebView 124.0.6367.219
on a temporary ARM64 emulator with a 1080 × 2400 display and four virtual
cores on the same Apple M1 Max. It loaded a local HTML asset without
network access. Both passes verified output on each 100-frame boundary.
The table reports mean milliseconds per frame, with 800 timed frames per
build and workload after warmup.

| Workload | Stock | G6 | Auto | Full | Full vs G6 | Wins vs G6 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| layer-mix | 10.157 | 4.237 | 4.193 | 2.964 | +43.0% | 8/8 |
| video-switch | 6.598 | 2.890 | 2.818 | 2.328 | +24.1% | 8/8 |
| echo | 2.852 | 2.082 | 2.029 | 2.058 | +1.2% | 4/8 |
| All | 6.536 | 3.069 | 3.013 | 2.450 | +25.3% | 20/24 |

Full won all 16 graphics blocks and four of eight sound blocks. The
[Android timing samples](g7-data/android.json) are separate from the desktop
results. This checks a mobile engine on virtual hardware. No physical
phone or tablet was measured. Device thermals, power use and sustained
speed on mobile hardware remain unknown.

## Verification

Each of the eight SIMD configurations matched 36,598,790 bytes of native
reference output across 7,939 lines. This included pre-blend layer IDs
and colors on the observable screens, normalized RGBA, sprite priorities
and both overflow flags. The trace checked the expected dispatch for
each line. The tests establish compatibility with the pinned LakeSnes
core. Independent hardware accuracy remains a separate question.

Conversion passed all 524,288 combinations of RGB555 and brightness, and
all 3,826 possible integer products in the brightness division. Blending
passed 8,192 combinations of two channels, operation, halving and layer
enable. Echo filtering passed 65,536 randomized signed sample and
coefficient sets across all eight ring positions.

All ten builds matched the native reference on 408 generated frames,
two Chrome recordings of 24 and 22 frames, 600 private PAL frames and
4,118 private NTSC frames. That totals 5,172 frames per build.
The diagnostic modules checked serialized state, normalized pixels,
sample counts and PCM. Independent release checks compared WRAM, normalized
pixels, sample counts and PCM. A deliberate pixel error reduced to one input
on frame four. The generated suite also passed with the event clock and
full SIMD enabled together. The original Mode 1 builds and the two G6
controls reproduced their earlier release and diagnostic bytes.

### Live Chrome player

The paired site reproduced the exact measured full and scalar hybrid
modules. Normal startup fetched only the SIMD module. With validation
forced off, Chrome fetched only the scalar module. Loader tests also
exercised an invalid or missing SIMD binary. The following ExHiROM
samples were collected after priming, with zero audio underruns.

| Module | Viewport | PAL fps | NTSC fps | Canvas updates | Coalesced frames | Total canvas ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Full | Desktop | 50.5 | 59.8 | 68 | 0 | 1.1 |
| Full | Phone | 50.6 | 59.4 | 63 | 5 | 1.3 |
| Scalar | Desktop | 50.6 | 59.7 | 63 | 5 | 1.9 |
| Scalar | Phone | 50.5 | 60.0 | 68 | 0 | 2.6 |

Both viewports used the desktop CPU. The short samples measure live
pacing separately from maximum throughput. Some presentation callbacks
combined multiple frames even though the console kept its regional rate.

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
  SIMD counts are static vector instructions from llvm-objdump.
- The [module metadata](g7-data/matrix.json), [timing samples](g7-data/timings.csv)
  and [per-workload statistics](g7-data/summary.csv) omit input paths and
  digests. The single-engine comparison is labeled `screen`. The three-engine
  repeat is labeled `final`. Compare builds within the same run.
