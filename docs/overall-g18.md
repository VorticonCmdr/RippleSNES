# RippleSNES G18 versus the original LakeSnes Wasm

**G18 took 0.716 ms per frame in Chrome, down from 4.714 ms for the
archived LakeSnes player.** That gives 6.58× the throughput. With rewind
history and battery change detection enabled, G18 took 0.726 ms per frame,
a 6.50× gain. These measurements cover four recordings of NTSC Lemmings
on an Apple M1 Max. They measure uncapped emulation, including frame and
audio generation. Normal playback still follows the console's clock.

[Explore the timings and profiles by workload](overall-g18.html) ·
[Original comparison data](overall-g18-data/chrome-original.json) ·
[G18 release results](g18-results.md)

## Four recordings on the original build

We ran the archived 99,159-byte Wasm again alongside the current release.
Each path completed 23,400 timed frames. Every G18 path beat the original
in all 234 paired blocks. All output checks passed.

| Chrome 159 | Mean ms/frame | p95 block ms/frame | Uncapped frames/s | Throughput | Time saved |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original LakeSnes | 4.714 | 5.680 | 212 | 1.00× | — |
| G18 scalar fallback | 1.103 | 1.285 | 907 | 4.28× | 76.6% |
| G18 SIMD | 0.716 | 0.841 | 1,397 | 6.58× | 84.8% |
| G18 SIMD with rewind | 0.726 | 0.859 | 1,378 | 6.50× | 84.6% |

| Recording | Timed frames per run | Original ms | Scalar ms | SIMD ms | SIMD + rewind ms | SIMD gain | With rewind |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Level 1 win | 3,500 | 5.042 | 1.031 | 0.723 | 0.732 | 6.98× | 6.89× |
| Two players | 1,400 | 4.759 | 1.096 | 0.701 | 0.711 | 6.79× | 6.69× |
| Password | 1,200 | 4.324 | 1.062 | 0.649 | 0.659 | 6.67× | 6.56× |
| Boot and title | 5,600 | 4.582 | 1.158 | 0.730 | 0.739 | 6.28× | 6.20× |

Each frame counts equally, so boot and title contribute 48% of the result.
The two runs with history averaged 0.7260 and 0.7251 ms/frame. Recording
rewind history and checking battery RAM added about 9.6 µs per frame on
average. This measures forward play with snapshots enabled.

The [G12 comparison](overall-results.md) measured 5.52× without history and
5.36× with it. With history, throughput rose about **21%** from G12 to G18
on the same recordings. That comparison spans separate sessions. The
original player's mean moved by only 0.2% between sessions.

## Wider workload comparison

The original wrapper accepts only 1 MiB cartridges and assumes NTSC.
For the mixed comparison we used [G0](g0.md), which has the stock
LakeSnes core and a general cartridge loader. The two vendored SNES
source trees match byte for byte. G0 uses the same host interface as G18.

Seven generated programs cover CPU instructions, memory copies, DMA,
tile rendering, PAL mode changes, raster effects and BRR audio. The
eighth case reuses frames 601–1,000 of Level 1. Each case contributes
800 timed frames per path across two runs. Four generated programs
run in forced blank, so this suite puts more weight on non-video work.

| Desktop engine | G0 ms | Scalar ms | SIMD ms | SIMD + rewind ms | Scalar gain | SIMD gain | With rewind |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [Chrome 159](overall-g18-data/chrome.json) | 3.304 | 0.812 | 0.603 | 0.621 | 4.07× | 5.48× | 5.32× |
| [Firefox 162](overall-g18-data/firefox.json) | 3.774 | 0.945 | 0.695 | 0.714 | 4.00× | 5.43× | 5.28× |
| [WebKit 27.2](overall-g18-data/webkit.json) | 3.214 | 0.788 | 0.569 | 0.578 | 4.08× | 5.65× | 5.56× |

Every G18 path won all 64 paired blocks per browser. All checkpoints
matched. Removing the Level 1 excerpt leaves SIMD gains of 5.38× in
Chrome, 5.36× in Firefox and 5.57× in WebKit. These are averages for
the chosen programs. In Chrome, individual SIMD gains ranged from 3.38×
on BRR audio to 7.29× on NTSC tiles. Vectorization helped most when
drawing active scanlines. On the memory-copy loop, scalar and SIMD
took 0.468 and 0.463 ms/frame respectively.

## Where G18 spends time

The two hottest Wasm functions together account for **48.4%** of
recorded playback with rewind. `ppu_runLine` takes **25.1%** and
`snes_cpuRead` **23.3%**. The first includes several stages of
rendering. The second includes access timing, DMA checks, clock
advancement on short accesses, page lookup and open bus updates.

| Chrome profile | Samples | Video | Clock | Bus | CPU | SPC/APU | DSP | DMA | History | Other |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [Recordings, SIMD + rewind](overall-g18-data/g18/full-simd-rewind.json) | 55,288 | 26.9% | 5.0% | 25.9% | 17.9% | 13.2% | 6.5% | 3.3% | 1.0% | 0.3% |
| [Recordings, SIMD core](overall-g18-data/g18/full-simd-core.json) | 54,424 | 27.6% | 4.8% | 26.0% | 18.0% | 13.4% | 6.6% | 3.3% | 0.0% | 0.2% |
| [Mixed, SIMD + rewind](overall-g18-data/g18/mixed-simd-rewind.json) | 12,892 | 31.0% | 12.3% | 18.0% | 12.5% | 13.0% | 5.7% | 4.6% | 1.5% | 1.2% |
| [Mixed, scalar + rewind](overall-g18-data/g18/mixed-scalar-rewind.json) | 17,181 | 48.1% | 9.1% | 13.8% | 9.2% | 10.0% | 4.3% | 3.4% | 1.3% | 0.9% |

The two sampling intervals put replay video at 27.0% and 26.8%.
The CPU interpreter itself accounts for 17.9%, including instruction
semantics. Adding memory and timing brings the total to **48.8%**.
Audio takes **19.7%** across the SPC700, APU and DSP. Combined shares
use the unrounded samples. History includes functions recognized as
save or snapshot work. The direct 9.6 µs timing difference also captures
costs outside those functions.

Compared with the [G12 profile](profile-results.md), bus and clock
together fell from 37.3% to **30.9%** on the replays. [G13](g13-results.md)
moved much of the common clock path into bus functions, so the drop in
`snes_runCycles` alone overstates the saving. Video stayed near 27% while
the entire frame became faster. Applying each share to its unprofiled
frame time puts video at roughly 237 µs in G12 and 195 µs in G18.
These are estimates from separate runs.

### What calls the hot functions

- Of the samples inside `snes_cpuRead`, **32.3%** came directly from
  [the opcode group loop](../core/cpu_group.h), 19.7% from `cpu_lda`
  and 12.0% from `cpu_adrDp`. Chrome could not resolve the immediate
  Wasm caller for 12.5%. These are sample shares within the helper,
  independent of how many times it was called.
- Of samples inside `snes_runCycles`, 63.5% came from CPU reads and
  21.9% from `dma_handleDma`. In the mixed suite, `snes_runFrame`
  was the largest caller at 55.0%. The same clock routine handles
  long waits and accesses that cross hardware events.
- The memory-copy test spent 54.8% on bus and clock combined.
  Raster effects spent 69.7% on video. Continuous DMA spent 39.9%
  in DMA itself, with PPU register writes counted under video even
  during forced blank. A single workload can give a misleading
  picture of the whole emulator.

### Inside the renderer

The [diagnostic build](../lab/render.py) keeps the major stages in
separate functions. In that build, video's share rose from 26.9% to
29.0% on the recordings. Use the rows below to rank work within the
diagnostic. Each entry is a percentage of the whole run.

| Diagnostic | Backgrounds including affine | Color output | Sprite evaluation | Sprite overlay | Line setup | Other video |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Recordings](overall-g18-data/split/full-simd-rewind.json) | 13.5% | 10.6% | 1.1% | 0.8% | 1.4% | 1.6% |
| [Mixed](overall-g18-data/split/mixed-simd-rewind.json) | 16.9% | 7.6% | 1.7% | 1.3% | 1.4% | 2.9% |

Backgrounds and final color output together account for about 83% of
the diagnostic's video samples on the recordings. Level 1 spent more
on color output (11.8%) than tiles (9.7%). Boot and title reversed
that order, spending 16.9% on tiles and 10.0% on color output. Sprite
evaluation and overlay together reached 11.7% on raster effects.

## What to test next

1. **Start with timed CPU reads.** Count mapped reads by access length,
   event crossings, DMA and I/O fallback in a separate build. Benchmark
   a common mapped-page path that reuses the [page descriptor](../core/bus_map.h)
   for timing and data, checking first whether the compiler already
   reuses the lookup. Fetch the byte after DMA and preserve open bus,
   refresh, interrupts and [APU addition order](../core/quiet_clock.h).
   Test both instruction fetches and data loads. Cutting the entire
   `snes_cpuRead` cost by 10% would give about **2.4%** more throughput.
   Restricting that saving to reads directly from `cpu_runGroup` would
   yield only **0.8%**.
2. **Focus video experiments on backgrounds and output.** Measure how
   often a full tile row is transparent or opaque before adding a
   shortcut to [tile composition](../core/mode1.h). Separately test a
   [color output](../core/simd_color.h) loop for lines without clipping,
   color math or subscreen output. A 10% reduction across both stages
   would be worth roughly **2.5%** in the diagnostic. The small share
   for setup limits the payoff of further priority caching.
3. **Profile audio before changing it.** Separate SPC instruction timing,
   memory access, timers and DSP voice processing. Cutting all audio
   time by 10% would yield about **2.0%** on the recordings. A similar
   reduction in `dsp_cycle` alone would give only **0.6%**. Check exact
   PCM, sample counts and saved states across PAL and NTSC.

These are sensitivity estimates assuming all other costs stay fixed.
For a fraction `s` of total time reduced by 10%, the throughput
multiplier is `1 / (1 - 0.10 × s)`. No new optimization was enabled
for this study.

## Measurement and validation

- All desktop browsers ran separately under Playwright on one Apple M1 Max.
  No physical phones or tablets were tested. The archived and G0 module
  hashes, browser versions, workload order, cartridge hashes and controller
  inputs matched the local G12 runs. G18's modules matched the served build
  byte for byte. Its 139,387-byte SIMD binary compresses to 35,591 bytes
  with Brotli, up from 23,063 compressed bytes for the archived player.
  The 135,653-byte scalar fallback is the one G18 ships from G17.
- The [harness](../lab/bench.js) creates fresh instances, warms up for 600
  frames, rotates run order every 100 frames and reverses initial order
  for the second pass. Only complete blocks count. Each gain divides the
  baseline mean by the new mean. The p95 is over 100-frame block means.
- The [timer](../lab/measure.js) includes controller updates, emulation,
  framebuffer generation and stereo PCM. The original interface uses two
  pad calls, a frame call and a PCM pull. G18 can use one call and emit a
  smaller framebuffer when the mode allows. Both savings count toward
  the overall gain. The [rewind path](../web/playback.js) uses the same
  SIMD module with periodic snapshots, PCM views and battery checks.
  Run-ahead is off. Loading, validation, storage, worker transfers, audio
  delivery, display and pacing are outside the timer.
- After every 100 frames, including warmup, the harness checks 128 KiB
  WRAM, normalized 512 × 480 RGBA, sample count and the last frame's
  stereo PCM byte for byte. These checkpoints can miss transient errors.
  The diagnostic tests also cover state exchange and prediction.
- [Chrome sampling](../lab/profile.js) runs separately after the same
  warmup. Each symbolized module starts with the exact bytes of its
  stripped counterpart. We requested 173 and 263 µs sampling intervals
  on separate passes. The [report](../lab/profile_report.py) counts each
  sample once at its innermost function, normalizes within each capture
  and weights captures by elapsed time. The profiler affects execution,
  so only unprofiled runs determine speedups. Local raw stacks and input
  fingerprints stay out of the published data.

## Reproduce

Use the [build prerequisites](../README.md#build-and-play), Node,
Playwright and installed browser engines. The following commands use the
seven generated cases, with no external cartridges required.

```sh
npm run overall-g18:build
npm run overall-g18:check
npm run overall-g18:bench -- --engines chrome,firefox,webkit
npm run overall-g18:sample -- --match build/overall-g18/chrome.json
npm run overall-g18:sample -- --render split --match build/overall-g18/chrome.json
npm run overall-g18:report
```

For the recorded comparisons, supply [local input manifests](g1.md#private-inputs)
and the archived Wasm. Its SHA-256 is
`53fd73ec98dc3634ccf11026c6c74b876b00181ea3d43ffe48fa5d7eec5bd573`.
The original wrapper requires 1 MiB NTSC LoROM cartridges. These commands
replace the generated-only results under `build/overall-g18/`. The sampler's
`--match` uses the full local timing files to check inputs and module identity.

```bash
full=(--manifest build/private/overall.json --cases level1-win,two-player,password,boot-title --blocks all)
mixed=(--manifest build/private/manifest.json --cases private-ntsc,cpu-loop,bus-copy,dma-stream,lo-tiles-ntsc,hi-modes-pal,raster-mix,brr)
npm run overall-g18:bench -- --original ../build/benchmark/stock/site/player.wasm "${full[@]}"
npm run overall-g18:bench -- --engines chrome,firefox,webkit "${mixed[@]}"
full+=(--match build/overall-g18/chrome-original.json)
mixed+=(--match build/overall-g18/chrome.json)
npm run overall-g18:sample -- "${full[@]}"
npm run overall-g18:sample -- "${mixed[@]}"
npm run overall-g18:sample -- --render split "${full[@]}"
npm run overall-g18:sample -- --render split "${mixed[@]}"
npm run overall-g18:sample -- --core "${full[@]}"
npm run overall-g18:sample -- --scalar "${mixed[@]}"
npm run overall-g18:report
```

To inspect the archived percentages directly, run
`python3 lab/profile_report.py docs/overall-g18-data/g18/*.json` and
`python3 lab/render_report.py docs/overall-g18-data`.
