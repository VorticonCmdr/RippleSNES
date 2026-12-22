# G4 frame output measurements

**Use burst-compact as the optimized comparison for G5.** It won all
72 paired blocks against G3 direct-burst. Across the three workloads it
raised throughput by 13.6% in Chrome, 14.8% in Firefox and 14.9% in
WebKit. On the private NTSC replay the gains were 13.5%, 15.1% and 13.6%
respectively. Most of the gain comes from writing RGBA at composition
time. Fixed-size RGBA is a useful option for hosts that assume a stable
framebuffer address and dimensions.

The compact module adds 1,484 bytes to G3 or 621 bytes after Brotli.
The largest observed linear memory allocation increased by one 64 KiB
Wasm page. The default site keeps the reference module, and the browser
player accepts both output interfaces. See the [build guide](g4.md).

## Verification

All six builds matched native LakeSnes across 288 generated frames,
600 private PAL frames, 4,118 private NTSC frames and a separate
22-frame recording exported from the browser. Diagnostic builds compared
serialized state, video and audio. Release builds checked WRAM, normalized
RGBA including borders, sample count and PCM. The fault injection reduced
to a single active button on frame four. Both new paths also matched
all generated frames with G3 optimizations and the earlier Mode 1 and
event-clock patches enabled together.

Each browser read back 32 transition frames for stock, direct-burst and
burst-compact. Every pixel matched after nearest-neighbor normalization.
The tests cover low and high resolution within the same frame, pseudo-hires,
interlace, overscan, field order and the switch back to compact output.
This evidence establishes agreement with LakeSnes on the tested inputs.

In the Chrome player smoke test with burst-compact, the desktop viewport
ran at 50.9 PAL and 60.1 NTSC fps. The phone viewport ran at 51.2 PAL
and 59.7 NTSC fps. In short ExHiROM samples after priming, the desktop
drew 68 frames with none coalesced, and the phone viewport drew 59 with
nine coalesced. Total canvas write time was 1.2 and 0.8 ms respectively.
Neither sample recorded an audio underrun. A separate stock module run
also passed on the updated player, with 12 desktop and zero phone frames
coalesced. The short samples vary with browser scheduling. Both viewports
used the same desktop CPU. Physical mobile hardware remains untested.

## Direct comparison with G3

All three time columns are uncapped ms/frame. The reference is G3
direct-burst. Both candidates keep its CPU and SPC700 bindings, page map
and DMA changes. Wins compare compact with the G3 reference.

| Browser | Workload | G3 | RGBA | Compact | RGBA gain | Compact gain | Wins |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome | lo-tiles-ntsc | 3.558 | 3.157 | 3.075 | +12.7% | +15.7% | 8/8 |
| Chrome | video-switch | 3.918 | 3.555 | 3.501 | +10.2% | +11.9% | 8/8 |
| Chrome | private-ntsc | 3.724 | 3.348 | 3.280 | +11.2% | +13.5% | 8/8 |
| Chrome | all | 3.733 | 3.353 | 3.286 | +11.3% | +13.6% | 24/24 |
| Firefox | lo-tiles-ntsc | 3.777 | 3.260 | 3.225 | +15.9% | +17.1% | 8/8 |
| Firefox | video-switch | 4.165 | 3.720 | 3.700 | +12.0% | +12.6% | 8/8 |
| Firefox | private-ntsc | 4.112 | 3.647 | 3.574 | +12.7% | +15.1% | 8/8 |
| Firefox | all | 4.018 | 3.542 | 3.500 | +13.4% | +14.8% | 24/24 |
| WebKit | lo-tiles-ntsc | 3.475 | 2.980 | 2.938 | +16.6% | +18.3% | 8/8 |
| WebKit | video-switch | 3.805 | 3.365 | 3.359 | +13.1% | +13.3% | 8/8 |
| WebKit | private-ntsc | 3.758 | 3.379 | 3.306 | +11.2% | +13.6% | 8/8 |
| WebKit | all | 3.679 | 3.241 | 3.201 | +13.5% | +14.9% | 24/24 |

## Frame traffic

For a complete 224-line progressive low-resolution frame the PPU produces
57,344 color samples. The following counts are logical output writes from
the implementation. The last column is the input size of one canvas upload.

| Path | PPU field writes | Final frame writes including borders | Byte-swap writes | Canvas bytes |
| --- | ---: | ---: | ---: | ---: |
| G3 | 344,064 | 983,040 | 983,040 | 983,040 |
| RGBA | 229,376 | 983,040 | 0 | 983,040 |
| Compact | 229,376 | 0 | 0 | 245,760 |

G3 writes two RGB triples for each low-resolution sample. It copies active
rows, clears borders and then reads and rewrites every output word. The
RGBA paths write one four-byte color per sample and an additional one for
each wide sample. Compact frames reuse the field's permanent black borders.
These counts exclude reads, metadata, initialization, GPU transfers and
cache behavior. The full-size fallback buffer stays allocated.

The separate dimension replay measured all 400 timed frames of both
the tile workload and the private recording at 256 × 240, a 75% reduction
in canvas payload. The switching program used 150 compact and 250 full
frames with 150 size changes, averaging 706,560 bytes per frame, down
28.1%. These figures assume one upload per emulated frame. The live
player can coalesce frames before drawing.

## Canvas cost

Mean microseconds per presenter call. Negative changes mean less time
spent in the call. Low and wide use a stable canvas size. Switch repeats
the transition program's 16-frame size sequence.

| Browser | Sequence | G3 | Compact | Change |
| --- | --- | ---: | ---: | ---: |
| Chrome | low | 39.3 | 11.7 | -27.5 |
| Chrome | wide | 37.9 | 26.0 | -11.9 |
| Chrome | switch | 26.6 | 24.6 | -2.0 |
| Firefox | low | 85.9 | 21.5 | -64.5 |
| Firefox | wide | 85.9 | 87.9 | +2.0 |
| Firefox | switch | 78.1 | 89.8 | +11.7 |
| WebKit | low | 107.4 | 33.2 | -74.2 |
| WebKit | wide | 101.6 | 95.7 | -5.9 |
| WebKit | switch | 97.7 | 78.1 | -19.5 |

The low-resolution sequences reduced submission time by 69–75%. Frequent
resizing increased the Firefox cost by 11.7 microseconds per draw. This
is smaller than the measured emulation saving on the switching workload.
Both wide paths submit the same size, so treat differences in those rows
as a measure of variability.

The browser test first draws real frames and reads them back at 512 × 480
using a separate canvas with smoothing disabled. It then uses fresh canvases
to avoid changing their backing stores through readback. After one warmup
block it times eight blocks of 64 submissions per sequence, alternating
build order. It reuses Wasm addresses and dimensions recorded during the
test. This measures the player’s ImageData lookup, canvas resizing and
putImageData submission. It excludes emulation, CSS compositing, scanout
and input latency. Browser timer resolution limits small comparisons.

## Build size and startup

| Build | Wasm bytes | Brotli bytes | Indirect sites |
| --- | ---: | ---: | ---: |
| stock | 98,351 | 22,631 | 695 |
| rgba | 99,509 | 23,011 | 695 |
| compact | 99,835 | 23,086 | 695 |
| direct-burst | 87,409 | 22,868 | 0 |
| burst-rgba | 88,567 | 23,447 | 0 |
| burst-compact | 88,893 | 23,489 | 0 |

The next table compares all builds with the original stock callbacks
and output. The first and median instantiation times include compilation
from decoded bytes in a running browser. Load includes copying the input,
initialization and mapper checks. Browser caching and timer rounding affect
these short measurements. Memory is the largest linear memory size observed
after load. It excludes browser and JIT allocations.

| Browser | Build | Instantiate first / median ms | Load median ms | Memory bytes | Mean ms/frame | p95 | vs stock | Wins |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome | stock | 1.0 / 0.85 | 0.70 | 12,845,056 | 3.948 | 4.240 | — | — |
| Chrome | rgba | 0.4 / 0.45 | 0.70 | 12,845,056 | 3.531 | 3.828 | +11.8% | 24/24 |
| Chrome | compact | 0.4 / 0.45 | 0.70 | 12,845,056 | 3.483 | 3.777 | +13.4% | 24/24 |
| Chrome | direct-burst | 0.6 / 0.50 | 0.70 | 12,845,056 | 3.733 | 3.973 | +5.8% | 24/24 |
| Chrome | burst-rgba | 0.8 / 0.45 | 0.70 | 12,910,592 | 3.353 | 3.591 | +17.7% | 24/24 |
| Chrome | burst-compact | 0.2 / 0.65 | 0.75 | 12,910,592 | 3.286 | 3.530 | +20.2% | 24/24 |
| Firefox | stock | 3.0 / 2.50 | 1.00 | 12,845,056 | 4.345 | 4.660 | — | — |
| Firefox | rgba | 1.0 / 1.00 | 0.00 | 12,845,056 | 3.868 | 4.270 | +12.3% | 24/24 |
| Firefox | compact | 1.0 / 1.00 | 0.00 | 12,845,056 | 3.823 | 4.170 | +13.7% | 24/24 |
| Firefox | direct-burst | 1.0 / 1.00 | 1.00 | 12,845,056 | 4.018 | 4.370 | +8.1% | 24/24 |
| Firefox | burst-rgba | 1.0 / 1.00 | 0.50 | 12,910,592 | 3.542 | 3.940 | +22.7% | 24/24 |
| Firefox | burst-compact | 1.0 / 2.50 | 1.00 | 12,910,592 | 3.500 | 3.850 | +24.2% | 24/24 |
| WebKit | stock | 2.0 / 1.00 | 0.50 | 12,845,056 | 3.886 | 4.290 | — | — |
| WebKit | rgba | 0.0 / 1.00 | 1.00 | 12,845,056 | 3.425 | 3.820 | +13.5% | 24/24 |
| WebKit | compact | 1.0 / 1.00 | 1.00 | 12,845,056 | 3.368 | 3.710 | +15.4% | 24/24 |
| WebKit | direct-burst | 1.0 / 1.00 | 1.00 | 12,845,056 | 3.679 | 4.000 | +5.6% | 24/24 |
| WebKit | burst-rgba | 0.0 / 0.00 | 1.00 | 12,910,592 | 3.241 | 3.660 | +19.9% | 24/24 |
| WebKit | burst-compact | 1.0 / 1.00 | 1.00 | 12,910,592 | 3.201 | 3.560 | +21.4% | 24/24 |

## Method

The host was an Apple M1 Max with Clang 21.1.8 targeting wasm32-wasi at O3,
Apple Clang 21.0.0 at O2 for the native reference, Node 25.6.1 and Playwright
1.66.0. Headless Chrome 159.0.8154.113, Firefox 162.0 and WebKit 27.2 ran
serially. All timed builds use the original renderer and clock.

Each workload runs twice with fresh instances. Reverse initialization order
on pass two and rotate execution order each 100-frame block. Warm up 600
frames per pass, then time four blocks. Compare normalized RGBA, WRAM,
sample count and PCM after every block outside the timer. Rendering, frame
output and sound generation are included in run_frame. All workloads
contribute 800 timed frames per build, so equal-workload and frame-weighted
means coincide. Throughput gain is reference mean divided by candidate mean
minus one. Wins count faster matched blocks. The p95 is nearest rank over
block means. Eight blocks per workload give limited precision. Only one
private replay was timed, using frames 601–1000 from power-on.

[Build metadata](g4-data/matrix.json), [raw timings](g4-data/timings.csv),
[workload statistics](g4-data/summary.csv), [frame sizes](g4-data/bytes.json)
and [canvas timings](g4-data/canvas.csv) exclude private input digests
and paths. See the [G4 guide](g4.md) for reproduction commands.
