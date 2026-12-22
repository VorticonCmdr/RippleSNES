# G15 active rendering profile

**Start with sparse sprites.** The G15 SIMD player spends about 30% of
replay time in video functions. A trial that skips transparent groups
of 16 sprite pixels increased whole-player throughput by **2.7%**.
Adding a decoded palette and cheaper line setup raised the combined
gain to **4.2%**. These are isolated experiments. The served G15
player, the scalar fallback and the reference build are unchanged.

## Where the frame goes

![Video costs by workload and rendering stage](render-data/stages.svg)

On the [four replays](render-data/release/full-simd-rewind.json),
Chrome attributed 28.8% of samples to `ppu_runLine` and 1.6% to PPU
register writes. On [four generated graphics programs](render-data/release/mixed-simd-rewind.json)
video ranged from 44.6% on NTSC tiles to 70.6% on raster effects.
All four keep rendering enabled throughout the measured interval.

Clang inlines the core drawing loops into `ppu_runLine`. The
[diagnostic build](../lab/render.py) keeps line and layer functions
separate while letting Clang optimize the inner loops. Each cell below
is a percentage of **whole-frame samples**. Only the first column
comes from the release. Read the other columns as approximate costs
within the diagnostic build. For example, the replay drawing stages,
register I/O and remaining video work add up to 32.0% there.

| Input | Release video | Diagnostic video | BG tiles and affine | Color output | Sprite evaluation | Sprite overlay | Setup and other video |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Level 1 win | 31.1 | 31.1 | 9.5 | 12.3 | 1.0 | 4.4 | 3.9 |
| Two players | 28.5 | 29.5 | 11.0 | 11.1 | 1.2 | 2.8 | 3.3 |
| Password | 23.9 | 24.0 | 9.8 | 9.1 | 0.5 | 0.9 | 3.5 |
| Boot and title | 31.6 | 34.6 | 16.3 | 10.7 | 1.1 | 3.1 | 3.5 |
| [All replays](render-data/split/full-simd-rewind.json) | 30.4 | 32.0 | 13.1 | 11.1 | 1.0 | 3.3 | 3.6 |
| NTSC tiles | 44.6 | 48.3 | 23.2 | 12.5 | 1.0 | 7.4 | 4.2 |
| PAL modes | 49.9 | 51.7 | 31.2 | 10.3 | 0.7 | 5.1 | 4.4 |
| Layer mix | 57.7 | 60.0 | 23.2 | 15.7 | 6.5 | 10.8 | 3.8 |
| Raster mix | 70.6 | 71.1 | 37.5 | 18.0 | 4.5 | 7.6 | 3.6 |
| [All generated](render-data/split/mixed-simd-rewind.json) | 57.9 | 59.7 | 30.0 | 14.6 | 3.4 | 7.7 | 3.9 |

**Backgrounds.** The Mode 1 loop took 7.3% on the replays. The general
tile loop took 3.8% and offset lookup another 1.9%. That last cost came
from the boot and title recording, which supplies 48% of measured
frames. The other three recordings used Mode 1 throughout active
rendering. The tile loops include tilemap access, decoding, priority
comparisons and per-layer window masking. A faster decoder can only
affect part of that budget.

**Output.** SIMD output includes palette fetch, clipping, color math,
brightness and RGBA stores. The [replay counters](render-data/full-counts.json)
show color math enabled on 60.5% of active lines and simple single-screen
output on 39.5%. The [generated programs](render-data/mixed-counts.json)
exercise more modes. In raster mix, 21.3% of active lines took the direct
color fallback. Scalar output alone used 9.1% of that case's samples.
The four recordings never exercised this fallback.

**Sprites and windows.** Evaluating sprites builds the line's sprite
buffer and updates hardware status. Overlay then merges that buffer
with the backgrounds. On the replays 91.5% of 16-pixel groups examined
by overlay were transparent. Rebuilding cached window spans took about
0.01% of replay samples. Per-pixel masking remains inside background,
sprite and color loops. Window flags were enabled on 31.7% of active
replay lines.

## Controlled rendering costs

A [controlled Chrome test](../lab/render_features.js) changes only the
initial display registers in the generated Mode 1 layer scene. It uses
the unchanged G15 release. Each row reports the whole frame and the
increment over the indicated comparison, in microseconds per frame.
These are costs of enabling features on one scene. The experiments
change what the game requests, so their differences are **not potential
speedups** for an equivalent renderer.

| Configuration | µs/frame | Compared with | Change |
| --- | ---: | --- | ---: |
| Backdrop, sprite evaluation still running | 508.3 | — | — |
| Backgrounds on | 642.7 | Backdrop | +134.4 |
| Main screen including sprites | 656.0 | Backgrounds on | +13.3 |
| Main with layer windows | 661.4 | Main | +5.3 |
| Main with fixed-color math | 688.9 | Main | +32.8 |
| Use subscreen for math | 745.8 | Fixed-color math | +56.9 |
| Mask both screens with layer windows | 756.6 | Subscreen math | +10.8 |
| Also gate color math by window | 754.7 | Mask both screens | −1.9 |

The additional screen and blending mattered more here than masks.
The final difference changed sign across runs. Keep it within timing
noise. Main and sub use the same layers, so averaging them can produce
identical pixels even when the renderer does extra work. Sprite
evaluation stays active even if the display masks hide every sprite.

The [eight runs](render-data/features.json) each warm up every
configuration for 600 frames, then time four 100-frame blocks. All
eight configurations share one compiled module per page. The schedule
rotates and reverses the order so each configuration occupies every
position equally often. Final pixel checksums were stable across runs.

## What improved whole-frame performance

The [trials](../lab/render_trials.py) modify temporary copies of G15
SIMD sources. Each one uses the same inputs and rewind settings as the
control. Chrome ran the [full recordings](render-data/chrome-full.json)
twice, measuring 23,400 frames per module. Times are ms/frame. The p95
column uses 100-frame block means. Gains are throughput changes relative
to G15.

| Module | Mean | p95 | Gain | Faster blocks |
| --- | ---: | ---: | ---: | ---: |
| G15 | 0.7574 | 0.900 | — | — |
| Separate functions for profiling | 0.7790 | 0.957 | −2.77% | 36/234 |
| Skip empty sprite groups | 0.7376 | 0.872 | +2.69% | 192/234 |
| Cache decoded palette | 0.7500 | 0.893 | +0.99% | 176/234 |
| Reuse priority ranks and skip unused lists | 0.7542 | 0.893 | +0.43% | 144/234 |
| **All three optimizations** | **0.7272** | **0.854** | **+4.16%** | **200/234** |

The combined trial saved 0.0302 ms/frame. Its two runs averaged 0.7237
and 0.7307 ms/frame, against 0.7582 and 0.7566 for G15. Gains ranged
from 1.5% on password to 6.0% on Level 1. Two players gained 4.4%,
boot and title 3.5%. The combined binary grew from 139,086 to 139,340
bytes and shrank by 47 bytes with Brotli. Code layout can affect timings,
so measure the production builds again before adopting these estimates.

### Generated graphics tests

Each pair of comparison runs contributes 3,200 measured frames per
module and browser. The four programs have equal frame counts.

| Browser | G15 ms | Combined ms | Sprites | Palette | Setup | Combined | Faster blocks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [Chrome 159](render-data/chrome-mixed.json) | 0.8018 | 0.7645 | +2.9% | +1.9% | +1.5% | +4.9% | 32/32 |
| [Firefox 162](render-data/firefox-mixed.json) | 0.8622 | 0.8128 | +3.6% | +3.0% | +1.6% | +6.1% | 27/32 |
| [WebKit 27.2](render-data/webkit-mixed.json) | 0.7356 | 0.6959 | +3.4% | +1.5% | +1.1% | +5.7% | 31/32 |

The combined trial gained 8.1–14.1% on NTSC tiles, where 99.8% of
sprite groups were transparent. It gained only 0.6–5.3% on layer mix,
where 62.8% were transparent. On that case the sprite change alone
lost 0.8% in Firefox. Include denser sprite scenes before shipping
and check whether a different group size helps.

## What to try next

1. **Skip empty sprite groups first.** A single SIMD load tests 16
   already evaluated pixels. Keep the existing per-pixel priority,
   window and palette rules for occupied groups. Preserve evaluation
   even if all the resulting pixels are transparent.
2. **Consider caching RGB555 expansion separately.** The trial uses
   1 KiB of derived data per console. It updates completed palette
   writes and reconstructs the table on state load. It keeps five-bit
   channels for the original blending and brightness rules. Verify
   partial writes, DMA, reset, restore and rollback before shipping.
3. **Treat line setup as a small follow-up.** The trial keeps the
   subscreen decision, skips priority lists consumed only by the old
   pixel fallback and reuses ranks until the effective mode changes.
   Its replay gain is small enough to warrant a repeat measurement.
4. **Investigate tile work next for larger gains.** Cutting the entire
   background cost by 20% would give about 2.7% more throughput on the
   replays or 6.4% on the graphics suite. Apply the same reduction to
   the whole output stage and the estimates are 2.3% and 3.0%. These
   scenarios use `1 / (1 − share × reduction)` with diagnostic shares.
   They assume all other costs stay fixed. They include work already
   affected by the trials and should not be added to observed gains.

## Method and verification

- The [sampler](../lab/profile.js) runs Chrome on Apple M1 Max with
  rewind and battery checks enabled, run-ahead off. The release control
  matched the G15 SIMD binary byte for byte. Named modules contain their
  entire stripped binary as a prefix and append debugging information.
  The two replay passes use 173 and 263 microsecond sampling intervals.
  The four graphics passes alternate those same intervals. Each capture
  uses a fresh page and 600 warmup frames per workload.
- Each sample counts once at its leaf. The [report](../lab/render_report.py)
  normalizes counts within each capture, then weights by elapsed loop
  time. The release yielded 57,912 replay samples and 16,563 graphics
  samples. The diagnostic build yielded 59,210 and 16,868. Its replay
  video shares were 31.9% and 32.1% at the two sampling rates.
  With sampling disabled, splitting the functions increased replay time
  2.85%, especially on boot and title. Treat stage shares as estimates.
  The [path counters](../lab/render_counts.h) ran separately without timing.
- The [benchmark](../lab/bench.js) times six stripped modules with the
  profiler off, rotating order every 100 frames and reversing initial
  module order for the second page. Each case warms up for 600 frames.
  Timings exclude loading, worker messaging, verification, presentation
  and audio delivery. Every block including warmup ended with matching
  normalized RGBA, WRAM, sample count and PCM. Full serialized states
  matched at the end of each run.
- The [18 generated tests](../checks/render.js) compared G15, both
  diagnostic modules and all four trials. Checks include frame pixels,
  PCM, state exchange, rewind, prediction and palette changes during
  VBlank. Further production testing would need targeted coverage of
  dense sprites and palette writes around DMA and restore.
- These results describe desktop SIMD, one game with four NTSC
  recordings and four synthetic programs. They do not predict scalar
  performance, physical phone results or a higher console refresh rate.

## Reproduce

Use the [build prerequisites](../README.md#build-and-play) and Playwright
browsers. For engines installed under `build/browsers`, set
`export PLAYWRIGHT_BROWSERS_PATH="$PWD/build/browsers"`. Generated inputs
require no game files.

```sh
npm run render:build
npm run render:check
npm run render:sample -- release --repeats 4
npm run render:sample -- split --repeats 4
node lab/render_counts.js build/render/release/mixed-simd-rewind.json > build/render/mixed-counts.json
npm run render:bench -- --engines chrome,firefox,webkit
npm run render:features
npm run render:report
```

With a [private manifest](g1.md#private-inputs) for the four recordings,
run the following as well.

```sh
render_recordings() {
  node "$@" --manifest build/private/overall.json \
    --cases level1-win,two-player,password,boot-title --blocks all
}
render_recordings lab/profile.js --render release
render_recordings lab/profile.js --render split
node lab/render_counts.js build/render/release/full-simd-rewind.json build/private/overall.json > build/render/full-counts.json
render_recordings lab/bench.js --render
npm run render:report
```

The [archive](render-data/) keeps sample counts, feature counts and
timings. Use `python3 lab/render_report.py docs/render-data` to print
the results. In the trial reports `stock` means G15 SIMD with rewind.
Raw CPU profiles and local comparison reports with private input
hashes stay under ignored `build/render`. Rerunning the same selection
replaces its local reports.
