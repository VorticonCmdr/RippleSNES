# G17 Decoded palette

**G17 improved Chrome SIMD throughput by 2.16% over G16** on four
recordings with rewind enabled. The mean saving was 15.7 µs per frame.
The four passes each showed a gain between 2.0% and 2.4%.
The new stress test rewrites all 256 palette entries every frame
and another 224 entries during rendering.

## What changed

The [PPU cache](../core/ppu_cache.h) uses 1 KiB per console to hold
the three five-bit RGB components of each CGRAM word in separate byte
lanes. [SIMD](../core/simd_color.h) can load four ready-to-blend colors
without repeating the shifts and masks for each group of pixels.
The [scalar renderer](../core/scanline.h) reads the same entries.
Direct color still derives its channels from the pixel and tile bits.
Color math, clipping and brightness happen at their original stages.

The [CGRAM write and restore hooks](../patches/g17-palette.patch)
operate on the original LakeSnes register and state paths. The first
write to `$2122` only latches the low byte. The second updates the
cache and the raw 16-bit word before the address advances. Bit 15
remains in CGRAM and does not affect the rendered color. CPU, DMA
and HDMA writes all take this path.

Reset clears both arrays. Save states contain the original CGRAM
words and port state. Loading rebuilds the decoded entries after
reading CGRAM, even when a low byte is pending. Rewind and run-ahead
use the same restore path. The table adds no bytes to saves.

## Recorded playback

[Chrome 159 on Apple M1 Max](g17-data/chrome-full-simd.json) ran
11,700 timed frames per pass for each player, or 46,800 per player
over four passes. All timings below are mean milliseconds per frame.
Throughput change is G16 time divided by G17 time minus one.

| Recording | G16 | G17 | Throughput | Faster blocks |
| --- | ---: | ---: | ---: | ---: |
| Level 1 win | 0.7530 | 0.7323 | +2.82% | 134/140 |
| Two players | 0.7295 | 0.7107 | +2.65% | 55/56 |
| Password | 0.6696 | 0.6596 | +1.51% | 43/48 |
| Boot and title | 0.7531 | 0.7400 | +1.76% | 199/224 |
| **Frame-weighted** | 0.7417 | 0.7260 | +2.16% | 431/468 |

The 95th percentile of 100-frame block means fell from 0.868 to
0.853 ms/frame. All four recordings are from NTSC Lemmings, with
boot and title accounting for 48% of measured frames. These are
uncapped emulator timings on one desktop machine. They measure
available processing time. Console speed and output frame rate
are unchanged.

## Generated graphics

The [graphics suite](../lab/suite.js) retains the five G16 programs
and adds a palette stress case. It keeps layer mix's tiles, sprites,
window rules and brightness bands at fixed scroll. VBlank DMA
alternates two complete palettes. HDMA writes a word per scanline
starting at entry 192, wrapping through zero. The test verifies
the resulting 512 bytes and checks that visible pixels change.

Each program contributes two 400-frame measurements, for a total of
4,800 timed frames per player and configuration. The G16 column and
G17 column include the new case. The five-case column gives the change
on just the previous suite for comparison.

| Engine and module | G16 | G17 | Throughput | Faster blocks | Five cases |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Chrome 159 SIMD](g17-data/chrome-mixed-simd.json) | 0.7857 | 0.7756 | +1.30% | 35/48 | +1.01% |
| [Firefox 162 SIMD](g17-data/firefox-mixed-simd.json) | 0.8329 | 0.8204 | +1.52% | 26/48 | +1.45% |
| [WebKit 27.2 SIMD](g17-data/webkit-mixed-simd.json) | 0.7235 | 0.7188 | +0.67% | 21/48 | +0.59% |
| [Chrome 159 scalar](g17-data/chrome-mixed-scalar.json) | 1.2678 | 1.2535 | +1.14% | 36/48 | +0.88% |
| [Firefox 162 scalar](g17-data/firefox-mixed-scalar.json) | 1.4119 | 1.4092 | +0.19% | 22/48 | +0.25% |
| [WebKit 27.2 scalar](g17-data/webkit-mixed-scalar.json) | 1.2265 | 1.2263 | +0.02% | 17/48 | -0.02% |

| Engine and module | NTSC tiles | PAL modes | Layer mix | Raster mix | Dense sprites | Palette DMA |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome SIMD | -0.11% | +2.91% | +0.57% | +1.28% | +0.22% | +2.85% |
| Firefox SIMD | -0.22% | +3.65% | +0.48% | +1.53% | +1.39% | +1.94% |
| WebKit SIMD | 0.00% | +0.97% | +2.20% | -0.25% | +0.31% | +1.09% |
| Chrome scalar | +0.68% | +1.49% | +1.53% | +0.17% | +0.68% | +2.37% |
| Firefox scalar | 0.00% | +0.43% | +0.08% | +0.38% | +0.33% | -0.08% |
| WebKit scalar | -0.81% | +0.25% | +0.37% | +0.09% | -0.19% | +0.19% |

All three SIMD engines gained throughput in both passes overall and
averaged gains on the palette stress case. Changes on individual
programs are less certain with just eight blocks. The two scalar passes
in Firefox and WebKit disagreed on the direction of the overall change,
so treat those results as flat. WebKit scalar on NTSC tiles had the
largest observed slowdown at 0.81%.

## Verification

- The G16 comparison modules match the [G16 release](g16-results.md)
  byte for byte. The standalone G17 site matches the timed player.
- The [PPU differential tests](../checks/ppu.c) compared each Wasm
  renderer to unmodified native LakeSnes in modes 0–7. Both matched
  36,598,790 bytes including RGBA, sprite pixels and priorities,
  overflow flags and the winning colors and layers on both screens.
  The tests cover all 65,536 possible raw words, incomplete and
  cancelled writes, address wraparound, readback, reset, restoring
  halfway through a write and palette changes between scanlines.
- All 58 Node checks passed. The [paired player tests](../checks/blank.js)
  compare 21 cases per module, including rewind, exchanged saves,
  run-ahead, pixels and audio. Chrome, Firefox and WebKit passed the
  browser checks with the SIMD worker and the scalar main thread.
  The two Wasm files served over LAN matched the measured binaries.
  No physical phones or tablets were tested.

| Wasm module | G16 bytes | G17 bytes | Change | G17 Brotli | Brotli change |
| --- | ---: | ---: | ---: | ---: | ---: |
| SIMD | 139,226 | 139,355 | +129 | 35,573 | +72 |
| Scalar | 135,472 | 135,653 | +181 | 34,621 | +75 |

## Reproduce

See the [build prerequisites](../README.md#build-and-play). Use
`npm run g17:build` for the standalone site. The paired commands use
`build/g17/g16` and `build/g17/site`. The checks require a native C
compiler, WASI Clang, Node and Playwright. For local browser installs
under `build/browsers`, set `export PLAYWRIGHT_BROWSERS_PATH="$PWD/build/browsers"`.

```sh
npm run g17:pair
npm run g17:check
RIPPLE_ENGINES=chrome,firefox,webkit npm run g17:browser
npm run g17:bench -- --engines chrome,firefox,webkit
npm run g17:bench -- --engines chrome,firefox,webkit --scalar
```

For the recorded comparison, supply a [private manifest](g1.md#private-inputs).

```sh
npm run g17:bench -- --manifest build/private/overall.json \
  --cases level1-win,two-player,password,boot-title --blocks all --repeats 4
```

The [benchmark](../lab/bench.js) uses fresh pages for each pass,
reverses module initialization on alternate passes and alternates
timing order every 100 frames. Each case warms up for 600 frames.
Rewind history and battery checks are active with prediction off.
Timings exclude startup, verification, worker messaging, presentation,
storage and audio delivery. The harness compares normalized RGBA,
WRAM, sample count and PCM after every block including warmup,
then compares the final serialized states. The [archived reports](g17-data/)
label G16 as `stock` and omit ROM and controller input hashes.
