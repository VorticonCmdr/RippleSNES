# G18 Scanline setup and priority reuse

**G18 improved Chrome SIMD throughput by 0.66% over G17** on four
recordings with rewind enabled. That saves about 4.8 µs per frame.
G18 ran faster in 304 of 468 timed blocks. The two-player replay
was effectively unchanged. G18 ships the optimization on SIMD.
The scalar fallback remains byte-identical to G17 because the scalar
experiment showed two repeatable slowdowns.

## What changed

The SIMD player’s [scanline renderer](../core/scanline.h) now remembers how to
rank background and sprite pixels for the last priority order it used.
It checks the current mode, the Mode 1 BG3 priority flag and the Mode 7
extended background flag (EXTBG). These select ten possible orders.
On a change the renderer clears the ranks, including entries unused in
the new mode, and rebuilds them from the original LakeSnes tables.
Reset and state restore invalidate the [cached ranks](../core/ppu_cache.h).
The key and ranks occupy 84 bytes per console and add nothing to saves.

[Line setup](../core/composition.h) still decides whether the subscreen
is needed on every active line. The decision accounts for hires,
pseudo-hires and color math. The scanline renderer reads layer enables
and windows directly, so only lines that use the pixel fallback build
the two ordered layer lists. Both paths use the same eligibility check.
Forced blank, sprite evaluation, palette handling and console timing are
unchanged.

## Recorded playback

[Chrome 159 on Apple M1 Max](g18-data/chrome-full-simd.json) ran
11,700 timed frames per pass for each player, or 46,800 per player over
four passes. Times are mean milliseconds per frame. Throughput change
is G17 time divided by G18 time minus one.

| Recording | G17 | G18 | Throughput | Faster blocks |
| --- | ---: | ---: | ---: | ---: |
| Level 1 win | 0.7379 | 0.7310 | +0.94% | 102/140 |
| Two players | 0.7130 | 0.7127 | +0.04% | 25/56 |
| Password | 0.6617 | 0.6577 | +0.61% | 32/48 |
| Boot and title | 0.7419 | 0.7371 | +0.65% | 145/224 |
| **Frame-weighted** | 0.7290 | 0.7242 | +0.66% | 304/468 |

The four pass totals improved by 0.64%, 0.31%, 0.81% and 0.89%.
The 95th percentile of 100-frame block means fell from 0.854 to
0.848 ms/frame. All four recordings are from NTSC Lemmings, with boot
and title accounting for 48% of measured frames. These are uncapped
emulator timings on one desktop machine. Console speed and output
frame rate are unchanged.

An [untimed counter pass](g18-data/full-counts.json) found only two
rank rebuilds in 2,465,406 active lines after warmup. Both occurred in
boot and title. The other three recordings reused ranks throughout.
This is nearly ideal for reuse, yet the overall gain is small because
G17 already spent little time on line setup.

## Generated graphics

The [graphics suite](../lab/suite.js) retains the six G17 workloads
and adds a stress case that changes priority on every visible line.
Two HDMA channels write BGMODE and SETINI, cycling through Mode 1,
Mode 1 with BG3 priority, Mode 7 and Mode 7 with EXTBG. A third
channel varies brightness. The [paired tests](../checks/blank.js)
also switch off each priority flag separately in G17, then check
that only the expected rows differ from the G18 image.

The scalar rows below compare G17 against the experimental scalar
build. The released fallback is unchanged. Each workload contributes
two 400-frame measurements, for 5,600 timed frames per configuration
and player. The last column shows throughput
change on the six original workloads alone.

| Engine and module | G17 | G18 | Throughput | Faster blocks | Original six |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Chrome 159 SIMD](g18-data/chrome-mixed-simd.json) | 0.8194 | 0.8130 | +0.78% | 36/56 | +1.03% |
| [Firefox 162 SIMD](g18-data/firefox-mixed-simd.json) | 0.8759 | 0.8625 | +1.55% | 31/56 | +1.79% |
| [WebKit 27.2 SIMD](g18-data/webkit-mixed-simd.json) | 0.7573 | 0.7548 | +0.33% | 23/56 | +0.35% |
| [Chrome 159 scalar trial](g18-data/chrome-mixed-scalar.json) | 1.2823 | 1.2831 | -0.06% | 26/56 | -0.12% |
| [Firefox 162 scalar trial](g18-data/firefox-mixed-scalar.json) | 1.4470 | 1.4402 | +0.47% | 26/56 | +0.19% |
| [WebKit 27.2 scalar trial](g18-data/webkit-mixed-scalar.json) | 1.2555 | 1.2530 | +0.20% | 23/56 | +0.19% |

| Engine and module | NTSC tiles | PAL modes | Layer mix | Raster mix | Dense sprites | Palette DMA | Priority switch |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome SIMD | +0.97% | +1.10% | +0.61% | +1.00% | +1.74% | +0.64% | -0.27% |
| Firefox SIMD | +0.65% | +1.15% | +3.29% | +0.44% | +2.12% | +3.45% | +0.54% |
| WebKit SIMD | +0.52% | +0.58% | +0.19% | +1.13% | -0.16% | -0.37% | +0.25% |
| Chrome scalar | +0.63% | -0.14% | -0.42% | +0.26% | -0.80% | -0.06% | +0.22% |
| Firefox scalar | -0.94% | -2.01% | +0.98% | +0.68% | +0.91% | +0.67% | +1.91% |
| WebKit scalar | +0.27% | -0.62% | +1.22% | +0.17% | -1.32% | +1.26% | +0.26% |

The [graphics counters](g18-data/mixed-counts.json) measured 89,600
rebuilds in 89,600 active lines of the new stress case and zero in
89,600 lines of NTSC tiles. Even when ranks change every line, the
renderer still avoids constructing fallback lists. The stress case
ranged from −0.27% to +0.54% on SIMD.

Each SIMD browser gained throughput across the suite in both passes.
Each scalar browser gained in one pass and lost in the other, so
treat the scalar averages as roughly flat. Individual cases have
only eight blocks each.

We repeated the two largest scalar slowdowns separately
six more times, 2,400 timed frames per player per case. The results
below are independent of the suite averages.

| Scalar trial | G17 | Trial | Throughput | Faster blocks |
| --- | ---: | ---: | ---: | ---: |
| [Firefox PAL modes](g18-data/firefox-full-scalar.json) | 1.1583 | 1.1721 | −1.17% | 7/24 |
| [WebKit dense sprites](g18-data/webkit-full-scalar.json) | 1.3146 | 1.3312 | −1.25% | 6/24 |

Firefox lost five passes and tied once. WebKit lost all six.
The scalar trial remains available at `build/g18/scalar-trial.wasm`
in the paired build. The browser never selects it.

## Verification

- The G17 control modules match the [G17 release](g17-results.md) byte
  for byte. The standalone and paired G18 sites match each other.
- The [PPU tests](../checks/ppu.c) cover all 100 ordered pairs of
  priority orders, varying subscreen usage, and a save taken with BG3
  priority active, restored after rendering with EXTBG. They also
  exercise random register changes between scanlines.
- The G18 SIMD renderer and scalar trial each matched 37,534,620 bytes
  from unmodified native LakeSnes, including RGBA, sprite pixels and priorities,
  overflow flags and the winning colors and layers on both screens.
  A separate build routed Modes 1 and 7 through the pixel fallback.
  All bytes still matched with 2,736 fallback lines.
- All 60 Node tests passed, including 22 paired cases per module.
  They check rendering, PCM, state exchange, rewind and prediction.
  Chrome, Firefox and WebKit passed the browser checks with the SIMD
  worker and the scalar main thread. The two files served over LAN
  matched the timed SIMD module and G17 fallback. Physical phones and
  tablets were not tested.

| Wasm module | G17 bytes | G18 bytes | Change | G18 Brotli | Brotli change |
| --- | ---: | ---: | ---: | ---: | ---: |
| SIMD | 139,355 | 139,387 | +32 | 35,591 | +18 |
| Scalar fallback | 135,653 | 135,653 | 0 | 34,621 | 0 |
| Scalar trial | 135,653 | 135,693 | +40 | 34,549 | −72 |

## Reproduce

See the [build prerequisites](../README.md#build-and-play). Use
`npm run g18:build` for the standalone site. The paired commands use
`build/g18/g17` and `build/g18/site`. The checks require a native C
compiler, WASI Clang, Node and Playwright. For local browser installs
under `build/browsers`, set `export PLAYWRIGHT_BROWSERS_PATH="$PWD/build/browsers"`.

```sh
npm run g18:pair
npm run g18:check
RIPPLE_ENGINES=chrome,firefox,webkit npm run g18:browser
npm run g18:bench -- --engines chrome,firefox,webkit
npm run g18:bench -- --engines chrome,firefox,webkit --scalar
npm run g18:bench -- --scalar --engines firefox --cases hi-modes-pal --blocks all --repeats 6
npm run g18:bench -- --scalar --engines webkit --cases dense-sprites --blocks all --repeats 6
npm run render:build -- priorities
node lab/render_counts.js build/g18/chrome-mixed-simd.json
```

With a [private recording manifest](g1.md#private-inputs), run the
replay comparison and the independent counter pass.

```sh
npm run g18:bench -- --manifest build/private/overall.json \
  --cases level1-win,two-player,password,boot-title --blocks all --repeats 4
node lab/render_counts.js build/g18/chrome-full-simd.json build/private/overall.json
```

The [benchmark](../lab/bench.js) uses fresh pages for each pass,
reverses module initialization on alternate passes and alternates
timing order every 100 frames. Each case warms up for 600 frames.
Rewind history and battery checks are active with prediction off.
Timings exclude startup, verification, worker messaging, presentation,
storage and audio delivery. The harness compares normalized RGBA,
WRAM, sample count and PCM after every block including warmup,
then compares the final serialized states. The [archived reports](g18-data/)
label G17 as `stock` and omit ROM and controller input hashes.
