# G1 measurements

On this four-workload suite the two optional hardware changes together
won all 96 paired blocks. The clock alone also won all 96. The Mode 1
path helps most on tile-heavy workloads. The audio program leaves the
screen blank and sees little benefit from that renderer. Keep the default
baseline for G2 so compiler changes can be isolated.

## Correctness

All four diagnostic variants matched the native reference on 4,910 frames
each, or 19,640 frame comparisons. This covers 192 generated frames
(eight programs × 24), a 4,118-frame NTSC Level 1 replay and 600 PAL
boot frames with idle controllers. The comparison includes all serialized
state, video and audio. Native compilation used Apple Clang 21.0.0 at O2.
The 12 module and manifest tests passed. A separate 23-frame recording
exported by the browser also replayed exactly across all four variants.

The injected mismatch appeared in frame four at RGBA byte 11. Five
reduction attempts left one active button in the four-frame prefix.
A separate changed controller signal produced a CPU-step mismatch.

## Timings

Apple M1 Max, LLVM 21.1.8 at O3 targeting wasm32-wasi, Node 25.6.1 and
Playwright 1.66.0. All runs were headless. These are uncapped milliseconds
per emulated frame, including rendering, RGBA conversion and output PCM.
The final two columns compare both flags together to stock. The p95 is
the 95th percentile of 100-frame block means. With eight samples per
workload this is the largest block mean. It does not measure frame jitter.

| Browser | Workload | Stock | Mode 1 | Events | Both | Stock / both p95 | Speedup | Wins |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome | lo-tiles-ntsc | 3.729 | 2.450 | 3.230 | 1.948 | 3.746 / 1.961 | 1.915× | 8/8 |
| Chrome | hi-modes-pal | 4.297 | 4.148 | 3.630 | 3.479 | 4.307 / 3.496 | 1.235× | 8/8 |
| Chrome | noise | 1.807 | 1.805 | 1.351 | 1.355 | 1.821 / 1.374 | 1.333× | 8/8 |
| Chrome | private-ntsc | 4.030 | 2.573 | 3.556 | 2.119 | 4.289 / 2.182 | 1.902× | 8/8 |
| Chrome | All | 3.466 | 2.744 | 2.942 | 2.225 | 4.303 / 3.492 | 1.557× | 32/32 |
| Firefox | lo-tiles-ntsc | 4.078 | 2.891 | 3.709 | 2.557 | 4.140 / 3.040 | 1.594× | 8/8 |
| Firefox | hi-modes-pal | 4.639 | 4.508 | 4.169 | 4.054 | 4.700 / 4.130 | 1.144× | 8/8 |
| Firefox | noise | 2.132 | 2.144 | 1.734 | 1.738 | 2.190 / 1.770 | 1.227× | 8/8 |
| Firefox | private-ntsc | 4.446 | 3.002 | 3.956 | 2.518 | 4.690 / 2.610 | 1.766× | 8/8 |
| Firefox | All | 3.824 | 3.136 | 3.392 | 2.717 | 4.690 / 4.090 | 1.408× | 32/32 |
| WebKit | lo-tiles-ntsc | 3.669 | 2.379 | 3.269 | 1.955 | 3.700 / 1.970 | 1.877× | 8/8 |
| WebKit | hi-modes-pal | 4.168 | 4.049 | 3.668 | 3.510 | 4.180 / 3.540 | 1.187× | 8/8 |
| WebKit | noise | 1.755 | 1.770 | 1.386 | 1.411 | 1.780 / 1.420 | 1.244× | 8/8 |
| WebKit | private-ntsc | 3.999 | 2.480 | 3.645 | 2.115 | 4.260 / 2.170 | 1.891× | 8/8 |
| WebKit | All | 3.398 | 2.669 | 2.992 | 2.248 | 4.230 / 3.520 | 1.511× | 32/32 |

Each workload has two runs with 600 warmup frames and 400 timed frames
per run. Equal-workload and frame-weighted means coincide. The private
NTSC workload uses frames 601–1000 of a Level 1 replay from power-on.
It includes startup scenes. These timings cannot be compared directly
with longer gameplay averages. WRAM, RGBA and final-frame PCM agreed at
every block boundary.

## Baseline profiles

Separate timed wrappers measured these mean ms/frame across the four
workloads. The PPU accounted for 58–63% of profiled time on the three
visible workloads across browsers. Clock, bus, DMA and CPU share a
residual, so these numbers cannot isolate the cost of opcode dispatch.

| Browser | PPU | APU | CPU, bus, clock and DMA | Output and loop | First instantiation |
| --- | ---: | ---: | ---: | ---: | ---: |
| Chrome 159.0.8154.113 | 1.978 | 0.223 | 1.199 | 0.190 | 0.7 ms |
| Firefox 162.0 | 2.130 | 0.273 | 1.289 | 0.200 | 6.0 ms |
| WebKit 27.2 | 1.986 | 0.174 | 1.114 | 0.177 | 2.0 ms |

First instantiation includes module compilation from memory on a fresh page.
It excludes network, file I/O and cartridge setup. Timer resolution and
engine caches limit precision. The largest observed post-load linear
memory was 12.25 MiB. The release runs use fixed buffers after loading.
Browser process memory was not measured.

| Player | Raw bytes | Brotli bytes |
| --- | ---: | ---: |
| stock | 98,351 | 22,631 |
| mode1 | 101,521 | 23,635 |
| events | 98,796 | 22,783 |
| both | 101,966 | 23,780 |

The [Chrome](g1-data/chrome.json), [Firefox](g1-data/firefox.json) and
[WebKit](g1-data/webkit.json) reports contain raw blocks, module hashes,
per-workload profile timings and launch costs. Private input hashes have
been removed from these copies. See [the reproduction guide](g1.md).

## Live presentation

A separate Chrome check of the baseline player used the ExHiROM controller
fixture. After the initial audio fill, the desktop viewport presented
68 of 68 emulated frames and spent 2.6 ms total inside putImageData.
The simulated phone presented 61 of 68 frames in 1.8 ms of canvas calls.
Seven intermediate frames were coalesced before display. Both recorded
zero worklet underruns. This short check measures JS submission time only.
It cannot measure screen latency, sustained frame pacing or real phones.

## Coverage limits

The raster programs test direct HDMA, ordinary DMA, one V IRQ, NMI,
native register widths and simple backgrounds. They do not establish
all pixel priorities, complex Mode 7 transforms, active indirect HDMA,
mid-scanline effects, edge-case interrupt timing or coprocessor behavior.
The audio fixture tests noise generation and port transfers. It does not
exercise every envelope, BRR stream, echo path or synchronization case.
The private inputs are two regional versions of a single title. Real
HiROM and ExHiROM games, additional titles, physical controllers, mobile
hardware and hardware-derived accuracy traces remain open coverage gaps.
The WebKit run used Playwright on macOS. Safari on iOS remains untested.
