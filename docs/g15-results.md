# G15 Forced blank

**G15 improved throughput by 0.95% over G14 on four Chrome replays.**
The mixed benchmark gained 10.7% in Chrome SIMD because half its
programs leave the screen blank throughout the timed interval.
The active graphics tests together ran 0.2% slower in that configuration.

## What changed

The [scanline renderer](../patches/forced-blank.patch) checks the forced
blank bit of INIDISP (`$2100`) once per visible line. When set, the PPU
outputs opaque black. G15 fills 256 main pixels directly and also fills
256 sub pixels on hires or pseudo-hires lines. It skips pixel composition
and brightness conversion. The same change applies to SIMD and scalar.

Field selection, row width, overscan storage and clearing of sprite
pixels happen before the shortcut. Mode 7 still updates its starting
coordinates. These details matter because states include both fields,
unused sub rows, sprite buffers and the Mode 7 starts. A brightness of
zero with forced blank clear still runs sprite evaluation and can set
overflow flags. The check uses the existing line timing and retains the
same limitations for mid-scanline register writes. No change to console
speed, rewind cadence, save format or ROM support is required.

## Recorded playback

The [full comparison](g15-data/chrome-full-simd.json) covers four NTSC
Lemmings recordings on an Apple M1 Max in Chrome 159.0.8154.113. Each
number is milliseconds per frame unless marked otherwise. Throughput
gain is G14 time divided by G15 time minus one.

| Recording | G14 | G15 | Gain | Faster blocks | Lines forced blank |
| --- | ---: | ---: | ---: | ---: | ---: |
| Level 1 win | 0.7779 | 0.7720 | +0.8% | 83/140 | 3.90% |
| Two players | 0.7480 | 0.7424 | +0.8% | 31/56 | 5.43% |
| Password | 0.6803 | 0.6719 | +1.2% | 28/48 | 7.59% |
| Boot and title | 0.7767 | 0.7685 | +1.1% | 115/224 | 7.02% |
| **Frame-weighted** | 0.7637 | 0.7565 | +0.95% | 257/468 | 5.95% |

Mean frame time fell by 0.0072 ms. The 95th percentile of 100-frame
block means stayed at 0.898 ms/frame to three decimal places. Across
four runs G14 averaged 0.7633, 0.7641, 0.7643 and 0.7632 ms/frame.
G15 averaged 0.7561, 0.7566, 0.7564 and 0.7570. The boot and title recording accounts
for 48% of measured frames. Excluding that recording leaves a gain of
0.85%. These measurements cover a single title and desktop hardware.

## Mixed workloads

The [scanline counter](../lab/blank.c) runs in a separate Wasm module.
It counts visible lines at entry to the renderer, excluding VBlank and
the first 600 frames. The [untimed replay](../lab/blank.js) checks
input hashes against each local report before counting. See the
[recording counts](g15-data/lines-full.json) and
[mixed counts](g15-data/lines-mixed.json).

Forced blank accounted for 156,066 of 2,621,472 visible scanlines
(5.95%) in one pass through the full replay set. It accounted for
365,428 of 717,404 lines (50.94%) in one pass through the mixed suite.

| Browser and module | G14 ms | G15 ms | Mixed gain | Blank gain | Active gain | Level 1 excerpt | Faster blocks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [Chrome 159.0.8154.113 SIMD](g15-data/chrome-mixed-simd.json) | 0.7081 | 0.6398 | +10.7% | +26.9% | -0.2% | +1.7% | 48/64 |
| [Firefox 162.0 SIMD](g15-data/firefox-mixed-simd.json) | 0.8087 | 0.7356 | +9.9% | +24.2% | +0.2% | -1.7% | 47/64 |
| [WebKit 27.2 SIMD](g15-data/webkit-mixed-simd.json) | 0.6487 | 0.5956 | +8.9% | +24.3% | -0.9% | -0.9% | 36/64 |
| [Chrome 159.0.8154.113 scalar](g15-data/chrome-mixed-scalar.json) | 0.9101 | 0.8397 | +8.4% | +26.4% | +0.7% | +0.7% | 52/64 |
| [Firefox 162.0 scalar](g15-data/firefox-mixed-scalar.json) | 1.0381 | 0.9695 | +7.1% | +22.7% | -0.4% | +0.5% | 47/64 |
| [WebKit 27.2 scalar](g15-data/webkit-mixed-scalar.json) | 0.8639 | 0.8119 | +6.4% | +23.4% | -0.6% | -0.1% | 44/64 |

The blank group comprises CPU loop, bus copy, DMA stream and BRR audio.
The active group comprises NTSC tiles, PAL modes and raster effects.
The blank group used forced blank on every line and the active group
on none. The eighth case is a Level 1 excerpt with 7.82% blank lines.
Each case contributes equally to the mixed time. Group gains use the
ratio of summed times.

G15 won all 192 paired blank blocks across the six configurations.
Active results were less consistent. WebKit SIMD was slower on all
three active tests and won just 2 of 24 active blocks. The largest
individual slowdown was 2.6% on NTSC tiles in Firefox scalar. Two
runs per case give limited precision for small differences. Profile
active backgrounds, sprites and color math separately to look for
gains during gameplay.

## Verification

- The [native checks](../checks/blank.c) verify 7,648 blank lines across
  all eight modes, both fields and both pseudo-hires settings. They
  check opaque black, untouched field data, sprite status at zero
  brightness and nonzero Mode 7 coordinates.
- [Wasm comparisons](../checks/blank.js) cover 19 generated cases per
  module, including NTSC and PAL HDMA blanking across a mode change
  and the overscan boundary. They compare pixels, audio, battery
  changes and state bytes, exchange G14 and G15 saves, rewind and
  enable prediction. All 54 G15 checks in Node passed.
- Every 100-frame benchmark block, including warmup, ended with
  matching normalized RGBA, WRAM, sample count and PCM. The full
  serialized states matched at the end of every paired run.
- Chrome, Firefox and WebKit passed the browser checks in worker
  SIMD and main-thread scalar configurations. Both files served by
  the LAN host matched the timed modules. In a mobile-sized Chrome
  viewport on the host, a save at frame 44 restored after rewinding
  to frame 30. Physical devices and their certificate trust settings
  were outside the test.

The G14 controls matched both previous release modules byte for byte.
With WASI Clang 21.1.8, the G15 SIMD module is 139,086 bytes (+1,168),
35,492 with Brotli (+130). Scalar is 135,315 bytes (+205), 34,304 with
Brotli (−92). The production modules contain no scanline counter.

## Reproduce

See the [build instructions](../README.md#build-and-play). Use
`npm run g15:build` for the standalone site. The following commands
build to `build/g15/g14` and `build/g15/site` and leave `build/site`
untouched. They use generated inputs, a native C compiler, Node,
Playwright and installed browser engines. If the engines are in
`build/browsers`, set `export PLAYWRIGHT_BROWSERS_PATH="$PWD/build/browsers"`.

```sh
npm run g15:pair
npm run g15:check
RIPPLE_ENGINES=chrome,firefox,webkit npm run g15:browser
npm run g15:bench -- --engines chrome,firefox,webkit
npm run g15:bench -- --engines chrome,firefox,webkit --scalar
node lab/blank.js build/g15/chrome-mixed-simd.json
```

To match the recorded comparisons, use the [local recording format](g1.md#private-inputs).

```sh
npm run g15:bench -- --manifest build/private/overall.json \
  --cases level1-win,two-player,password,boot-title --blocks all --repeats 4
benchmark_g15_mix() {
  npm run g15:bench -- --engines chrome,firefox,webkit "$@" \
    --manifest build/private/manifest.json \
    --cases private-ntsc,cpu-loop,bus-copy,dma-stream,lo-tiles-ntsc,hi-modes-pal,raster-mix,brr
}
benchmark_g15_mix
benchmark_g15_mix --scalar
node lab/blank.js build/g15/chrome-full-simd.json build/private/overall.json
node lab/blank.js build/g15/chrome-mixed-simd.json build/private/manifest.json
```

The [benchmark](../lab/bench.js) alternates players every 100 frames and
reverses initialization order on successive fresh pages. After 600 warmup
frames per case and run, the full comparison uses all complete blocks,
totaling 46,800 measured frames per player. Mixed tests use frames
601–1,000 for 6,400 measured frames per player and configuration.
History and battery checks are active. Run-ahead is off. Timings exclude
loading, verification, worker messaging, display, storage and audio
delivery. The [archived reports](g15-data/) label G14 as `stock` and
omit private input hashes. Repeating a configuration replaces its local
report under `build/g15`.
