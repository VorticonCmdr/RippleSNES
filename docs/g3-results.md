# G3 measurements

**Carry direct-burst forward as the optimized comparison build.** The
page map, DMA guard, channel masks and transfer spans with G2 direct
bindings beat both stock and G2 direct in all 96 paired blocks across
Chrome, Firefox and WebKit. Keep the original callback build as the
default reference. The [G3 guide](g3.md) shows how to select each change.

The size of the gain depends on how much DMA the program runs. Relative
to G2 direct, throughput rose **4.0–6.8% on the NTSC replay**, 2.3–3.2%
on the PAL graphics program, 9.2–11.9% on the memory-copy loop and
62.6–66.9% during continuous DMA. The four-workload mean gave gains of
11.0% in Chrome, 12.4% in Firefox and 11.1% in WebKit. Use the individual
workloads when estimating likely game performance.

The combined module is 87,409 bytes, up 1,616 bytes over G2 direct and
down 10,942 bytes from stock. With Brotli it is 22,868 bytes, up 555
bytes over direct and 237 over stock. It retains zero indirect call sites.

## Correctness

The native driver compared 98,010,221 bytes of observations and serialized
state per configuration against the unmodified core. The full G3 path,
G3 with the event clock, and channel masks alone all matched. This included
344,259 B-bus observations per run. Both span builds performed 122,929
transfers inside spans. The driver exercised all 256 banks, 2,048 pages,
both FastROM states, all three mappers, ten SRAM configurations and 64
DMA scenarios. These checks test agreement with LakeSnes. Hardware accuracy
needs independent evidence.

The ten Wasm builds each matched native LakeSnes on the ten generated
programs (240 frames), a 24-frame recording exported from the browser,
600 private PAL boot frames and 4,118 private NTSC frames. Diagnostic
modules checked serialized state, video and audio. Release modules checked
WRAM, pixels, PCM and sample counts. The deliberate pixel fault reduced
to a single active button on frame four. The player tests also passed
for every release.

Two additional configurations matched the same 240 generated frames.
One enabled only the page map and spans. The other added the G1 Mode 1
renderer and event clock to direct-burst. Rebuilding the G1 modules and
the G2 stock and direct modules reproduced their original Wasm bytes.

A short Chrome check with direct-burst measured 50.6 PAL and 60.4 NTSC
fps at desktop size, and 51.0 PAL and 60.3 NTSC fps in a phone viewport.
Each ExHiROM sample recorded 68 canvas updates after priming, zero
coalesced frames and zero audio underruns. Total canvas write time was
2.4 ms and 2.1 ms respectively. The phone viewport ran on the desktop
CPU. Performance on physical mobile hardware remains unmeasured.

## Chrome comparison of individual changes

The first run included the memory copy, DMA stream and private NTSC replay.
The second added PAL mode changes and repeated the stock and direct builds.
Use the same run for both sides of each comparison. The [build guide](g3.md)
maps variant names to site flags.

| Build | Wasm B | Brotli B | Indirect sites | Instantiate first / median ms | Load median ms | Mean ms/frame | p95 | Throughput | Wins |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| stock | 98,351 | 22,631 | 695 | 0.6 / 0.50 | 0.70 | 2.585 | 4.245 | — | — |
| direct | 85,793 | 22,313 | 0 | 0.3 / 0.40 | 0.70 | 2.513 | 4.149 | +2.9% | 24/24 |
| bus | 99,179 | 23,065 | 695 | 0.3 / 0.40 | 0.60 | 2.528 | 4.255 | +2.3% | 23/24 |
| guard | 98,465 | 22,758 | 695 | 0.4 / 0.45 | 0.75 | 2.565 | 4.187 | +0.8% | 16/24 |
| masks | 98,310 | 22,720 | 695 | 0.8 / 0.40 | 0.60 | 2.588 | 4.236 | -0.1% | 12/24 |
| dma | 98,396 | 22,688 | 695 | 0.4 / 0.50 | 0.65 | 2.591 | 4.185 | -0.2% | 9/24 |
| bus-dma | 99,196 | 22,976 | 695 | 0.4 / 0.55 | 0.75 | 2.455 | 4.075 | +5.3% | 24/24 |
| burst | 99,967 | 23,368 | 695 | 0.4 / 0.40 | 0.65 | 2.219 | 4.042 | +16.5% | 24/24 |
| direct-bus | 86,621 | 22,660 | 0 | 0.3 / 0.30 | 0.70 | 2.454 | 4.087 | +5.4% | 24/24 |
| direct-burst | 87,409 | 22,868 | 0 | 0.4 / 0.50 | 0.80 | 2.172 | 4.002 | +19.0% | 24/24 |

The page map alone gained 2.3% over stock. The idle guard and channel
masks together gained 2.1% on the private replay but lost 4.2% on the DMA
stream. Their isolated results give little reason to enable them on their
own. Adding quiet spans to bus-dma reduced the DMA stream from 1.801 to
1.139 ms/frame. The corresponding change on the replay was much smaller,
from 3.845 to 3.802 ms/frame.

## Three-engine comparison

Each row shows mean ms/frame. Both throughput columns use direct-burst
as the candidate. The first compares with stock, the second with the
G2 direct bindings. Wins compare direct-burst with stock.

| Browser | Workload | Stock | Direct | Burst | Direct + burst | vs stock | vs direct | Wins |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome | bus-copy | 1.877 | 1.825 | 1.715 | 1.671 | +12.3% | +9.2% | 8/8 |
| Chrome | dma-stream | 1.849 | 1.834 | 1.137 | 1.099 | +68.2% | +66.9% | 8/8 |
| Chrome | hi-modes-pal | 4.302 | 4.220 | 4.148 | 4.097 | +5.0% | +3.0% | 8/8 |
| Chrome | private-ntsc | 4.006 | 3.891 | 3.791 | 3.741 | +7.1% | +4.0% | 8/8 |
| Firefox | bus-copy | 2.367 | 2.194 | 2.062 | 1.961 | +20.7% | +11.9% | 8/8 |
| Firefox | dma-stream | 2.147 | 2.119 | 1.360 | 1.290 | +66.5% | +64.2% | 8/8 |
| Firefox | hi-modes-pal | 4.634 | 4.365 | 4.525 | 4.266 | +8.6% | +2.3% | 8/8 |
| Firefox | private-ntsc | 4.469 | 4.365 | 4.179 | 4.086 | +9.4% | +6.8% | 8/8 |
| WebKit | bus-copy | 1.839 | 1.800 | 1.665 | 1.646 | +11.7% | +9.3% | 8/8 |
| WebKit | dma-stream | 1.819 | 1.834 | 1.182 | 1.127 | +61.3% | +62.6% | 8/8 |
| WebKit | hi-modes-pal | 4.186 | 4.106 | 4.072 | 3.978 | +5.2% | +3.2% | 8/8 |
| WebKit | private-ntsc | 3.994 | 3.959 | 3.862 | 3.776 | +5.8% | +4.8% | 8/8 |

### Aggregate across four workloads

Throughput and wins below use stock as the reference. The continuous DMA
workload accounts for a quarter of the frames. Its proportion of total
execution time varies by build. These means depend on that mix.

| Browser | Build | Instantiate first / median ms | Load median ms | Mean ms/frame | p95 | Throughput | Wins |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome | stock | 0.8 / 0.45 | 0.75 | 3.008 | 4.304 | — | — |
| Chrome | direct | 0.3 / 0.40 | 0.60 | 2.943 | 4.224 | +2.2% | 28/32 |
| Chrome | burst | 0.4 / 0.40 | 0.65 | 2.698 | 4.154 | +11.5% | 32/32 |
| Chrome | direct-burst | 0.4 / 0.50 | 0.80 | 2.652 | 4.112 | +13.4% | 32/32 |
| Firefox | stock | 3.0 / 3.00 | 0.00 | 3.404 | 4.680 | — | — |
| Firefox | direct | 1.0 / 1.00 | 0.50 | 3.261 | 4.610 | +4.4% | 30/32 |
| Firefox | burst | 1.0 / 2.00 | 0.00 | 3.032 | 4.550 | +12.3% | 32/32 |
| Firefox | direct-burst | 1.0 / 2.50 | 0.50 | 2.901 | 4.350 | +17.4% | 32/32 |
| WebKit | stock | 1.0 / 1.00 | 0.00 | 2.959 | 4.240 | — | — |
| WebKit | direct | 1.0 / 1.00 | 0.50 | 2.925 | 4.230 | +1.2% | 24/32 |
| WebKit | burst | 0.0 / 1.00 | 0.00 | 2.696 | 4.150 | +9.8% | 32/32 |
| WebKit | direct-burst | 2.0 / 1.00 | 1.00 | 2.632 | 4.020 | +12.4% | 32/32 |

## Method

The host was an Apple M1 Max running Node 25.6.1 and Playwright 1.66.0
with Chrome 159.0.8154.113, Firefox 162.0 and WebKit 27.2 headless. Clang
21.1.8 targeted wasm32-wasi at O3. The native comparison used Apple Clang
21.0.0 at O2. All timed builds use the original renderer and clock.

- The generated copy loop exercises ROM fetches, mirrored WRAM, SRAM and
  FastROM toggles. The stream repeatedly transfers 8 KiB to VRAM during
  forced blank alongside direct and indirect HDMA. The PAL program cycles
  graphics modes with active HDMA. The local NTSC replay uses the first
  1,000 frames from power-on. Only one private title was timed.
- Each workload runs twice on fresh pages. Reverse module initialization
  on the second pass and rotate execution order each 100-frame block.
  Discard 600 warmup frames per pass and time the next four blocks.
  Compare WRAM, video, audio and sample count at block boundaries outside
  the timer. Rendering, RGBA conversion and PCM output are included.
- Equal-workload and frame-weighted means agree because each workload
  contributes 800 timed frames per build. Throughput change is the reference
  mean divided by the candidate mean minus one. Wins are strictly faster
  matched blocks. The p95 is nearest rank over block means, so the p95
  for a single workload is its slowest block. Small differences can be noise.
- Startup covers the first and median instantiation from decoded bytes in a
  running browser. Load covers copying the ROM and initializing the console.
  Timer rounding and compiler caching affect both. Browser launch, network
  transfer and first paint are outside the timer. Maximum observed linear
  memory after load was 12,845,056 bytes for every build. The 24 KiB map
  fits inside the observed allocations. Browser and JIT memory were not
  measured. Brotli uses Node defaults. Indirect sites are static Wasm
  instruction counts from llvm-objdump.
- [Module metadata](g3-data/matrix.json), [raw block timings](g3-data/timings.csv)
  and [per-workload statistics](g3-data/summary.csv) exclude private input
  paths and digests. The two runs are labeled `screen` and `final`.
