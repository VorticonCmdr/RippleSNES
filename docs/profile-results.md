# RippleSNES G12 performance profile

**Start with the hardware clock and mapped reads.** Together these two
changes delivered 11.6% more throughput on four replays in Chrome. Faster
rewind snapshots brought the combined gain to **15.2%**, saving 0.116 ms
per emulated frame. The same three changes gained **9.8%** across a
mixed suite. Adding a shortcut for forced blank brought the total to
**16.6% on the replays**. All are general-purpose experiments. The G12
player and default reference build remain unchanged.

## Where the time goes

![Execution time by subsystem and workload](profile-data/shares.svg)

| Chrome on M1 Max | Video | Clock | Bus | CPU | SPC/APU | DSP | DMA | History | Other |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Four replays, SIMD with history | 27.0% | 22.1% | 15.1% | 14.6% | 10.0% | 5.4% | 2.7% | 2.7% | 0.3% |
| Four replays, SIMD core | 27.9% | 23.0% | 15.3% | 15.2% | 10.3% | 5.4% | 2.8% | 0% | 0.2% |
| Mixed, SIMD with history | 35.6% | 22.1% | 9.5% | 10.4% | 9.8% | 4.6% | 3.5% | 3.5% | 1.0% |
| Mixed, scalar with history | 48.3% | 17.8% | 7.1% | 8.6% | 8.1% | 3.8% | 2.8% | 2.7% | 0.8% |

Clock and bus together accounted for 37.3% on the full replays with
history, calculated before rounding. These are shares within each
configuration. A larger clock share with
SIMD is consistent with the renderer getting faster. The
[previous benchmark](overall-results.md) measured the absolute change.

- On the replays, the hottest individual Wasm function was
  `ppu_runLine` at 25.6%. This includes inlined sprite evaluation,
  background drawing, compositing and conversion. The samples alone
  cannot distinguish those steps. Video ranged from 21.5% on the
  password recording to 28.5% during boot and title.
- `snes_runCycles` accounted for 22.1%. `snes_cpuRead` and `snes_read`
  accounted for another 7.9% and 6.0%. Each read can involve timing,
  pending DMA, a page lookup and open bus state. This work repeats
  across opcode fetches and data accesses.
- `cpu_doOpcode` took 5.4%, including instruction semantics.
  `cpu_runGroup` took 3.1%. Dispatch alone is only part of that work.
  Audio split across the SPC interpreter and bus, APU scheduling and
  the DSP. `dsp_cycle` alone accounted for 5.3%.
- Workload matters. Clock and bus reached 46.0% on the CPU loop.
  Video reached 69.7% on raster effects. DMA itself reached 27.2% on
  continuous transfers, with PPU register writes counted under video.
  That DMA stress test bears little resemblance to the replays.

## Isolating the changes

Each trial used the stripped G12 SIMD player with history as the control.
The profiler was off. Times are mean milliseconds per frame, p95 is the
95th percentile of 100-frame block means, and gains refer to throughput.

| Chrome trial | Replays ms | p95 | Gain | Faster blocks | Mixed ms | Gain | Faster blocks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| G12 | 0.882 | 1.018 | — | — | 0.774 | — | — |
| Short clock advances | 0.815 | 0.952 | +8.1% | 234/234 | 0.737 | +5.1% | 48/64 |
| Mapped reads | 0.857 | 0.992 | +2.8% | 226/234 | 0.763 | +1.4% | 47/64 |
| Clock and reads | 0.790 | 0.933 | +11.6% | 234/234 | 0.723 | +7.1% | 43/64 |
| Bulk snapshots | 0.862 | 1.002 | +2.2% | 214/234 | 0.757 | +2.3% | 60/64 |
| All three | 0.765 | 0.899 | **+15.2%** | **234/234** | 0.705 | **+9.8%** | **62/64** |

The three changes together cut replay time by 13.2%. Giving each
recording equal weight yielded 15.5% more throughput. The individual
gains were 13.8% on Level 1, 15.6% on two players, 17.0% on password
and 15.6% on boot and title. The combined Wasm grew by 667 bytes,
or 148 bytes with Brotli. See the [replay timings](profile-data/chrome-full.json)
and [mixed timings](profile-data/chrome-mixed.json).

1. **Short clock advances.** After the existing DMA check, inline the
   common six- and eight-cycle cases when the cached event boundary
   permits and DRAM refresh is clear. Leave event ticks to the existing
   loop. Preserve every floating-point addition in order for APU sync.
   The [G8 timing experiments](g8-results.md) showed why this matters.
2. **Mapped reads.** After timing, read directly from an existing mapped
   page and update open bus. Keep the ordinary path for I/O and unmapped
   addresses. Clock and reads together gained 18.7% on both the CPU loop
   and memory copy. They were slightly slower on the three graphics
   tests, where the CPU spends much of its time waiting.
3. **Bulk snapshots.** Reserve space and copy contiguous byte arrays and
   little-endian word arrays when saving. Preserve the format and the
   existing reader. This reduces the cost of periodic saves while
   retaining rewind. The core-only path has no periodic snapshots.

The [trial patch](../patches/profile-trials.patch) is isolated from the
release. Results for combinations come from separately compiled modules.
Code layout and inlining can affect the measurements.

## Forced blank and browser differences

The [blank-line trial](../patches/profile-blank.patch) fills an opaque
black row directly when forced blank is active. It keeps field selection,
width, sprite buffer clearing and Mode 7 start updates. This skips
per-pixel brightness and conversion work only when the hardware mandates
black output. We reran the control and the three changes together in
the same matrix as this fourth change.

| Workload and browser | G12 ms | Blank alone | First three | All four | All four ms | Faster blocks, all four |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Mixed, Chrome 159](profile-data/chrome-mixed-blank.json) | 0.774 | +9.1% | +9.7% | +21.4% | 0.638 | 61/64 |
| [Mixed, Firefox 162](profile-data/firefox-mixed-blank.json) | 0.894 | +8.3% | +10.0% | +21.1% | 0.738 | 54/64 |
| [Mixed, WebKit 27.2](profile-data/webkit-mixed-blank.json) | 0.734 | +8.4% | +13.0% | +24.4% | 0.590 | 61/64 |
| [Replays, Chrome 159](profile-data/chrome-full-blank.json) | 0.885 | +1.3% | +15.5% | +16.6% | 0.759 | 234/234 |

**The mixed average overstates what forced blank can deliver in play.**
Four of eight workloads spend the measured interval in forced blank.
In Chrome the shortcut alone gained 18.7–26.2% on the CPU, copy, DMA
and BRR tests. Its effect on the three active graphics tests ranged
from −1.2% to unchanged. Even with all four changes those three tests
gained just 0.9–2.1%. The slowest mixed blocks are still dominated
by drawing. Mixed p95 in Chrome moved from 1.107 to 1.084 ms/frame.

On the full replays the shortcut added just 1.0% over the first three
changes. Together the four cut time by 14.2%, saving 0.126 ms/frame.
The two runs averaged 0.879 and 0.890 ms for G12 versus 0.758 and
0.759 ms for all four. Replay p95 fell from 1.024 to 0.903 ms, about
the same as 0.901 ms for the first three. For planning, expect roughly
10–15% more throughput on workloads resembling these CPU-active tests.
Treat the blank shortcut as a separate opportunity for loading and
blanked scenes.

## Where to go next

- **Validate clock and read shortcuts first.** Replay CPU and bus traces
  around refresh, DMA starts, IRQ edges, FastROM switches and mapper
  boundaries. Check PAL and NTSC audio over longer sessions. Preserve
  the existing fallback whenever a condition is uncertain. Validate
  bulk saves separately with maximum SRAM and repeated restore cycles.
- **Profile the active renderer in more detail.** Use representative
  active scenes and separate background, sprite, window and color math
  costs before selecting the next SIMD change. For scale, cutting video
  time by 20% at the measured G12 shares would improve total throughput
  by 5.7% on replays, 7.7% on the mixed suite and 16.2% on raster effects.
  These are scenarios using `1 / (1 − share × reduction)`, measured
  against G12. They assume all other costs stay fixed.
- **Defer another dispatch rewrite.** Even halving the entire
  `cpu_doOpcode` leaf would yield about 2.8% on the replays. The
  [G9 grouping work](g9-results.md) already addressed loop overhead.
  A 20% cut across the whole audio subsystem would give about 3.2%.
  Timing and sample accuracy make that a more demanding target.

## Method and limits

We used the [same inputs and G12 binaries](overall-results.md) on an
Apple M1 Max. The four local NTSC recordings cover one title, Lemmings.
Boot and title contribute 48% of timed frames. The mixed suite consists
of seven generated programs and a short excerpt from the Level 1 replay.
These results do not establish an average across SNES games or devices.

The [sampler](../lab/profile.js) uses Chrome 159.0.8154.113 CPU profiles
on a blank page. We rebuilt with function names and verified the entire
stripped release as an identical byte prefix, then checked for the Wasm
name section. Each configuration used two fresh pages per workload and
600 warmup frames per run. Requested sampling intervals alternated
between 173 and 263 microseconds. The full SIMD playback profile contains
67,219 samples over 23,400 measured frames. The mixed SIMD profile has
16,162 samples over 6,400 frames.

The [report](../lab/profile_report.py) assigns each sample to its
innermost function once, including inlined code in its compiled caller.
It normalizes counts within each capture, then weights by elapsed time
in the replay loop. Sampling frequency can vary. The two full playback
runs agreed to within 0.2 percentage points per group after rounding.
History includes state handling and identified snapshot and battery
checks. Other includes unidentified work, idle time and residual JS.
Percentages are approximate and may not sum to 100% after rounding.

The [timing harness](../lab/bench.js) rotates players every 100 frames
and reverses initialization order on the second run. Each player runs
the same controller inputs and audio generation with rewind history and
battery checks active, run-ahead off. Startup, verification, worker
messaging, display and audio delivery are excluded. We compared WRAM,
normalized RGBA, stereo sample counts and PCM at every block boundary
including warmup, plus complete serialized states at each run's end.
All checkpoints and final states matched G12. The [additional checks](../checks/profile.js)
exchanged snapshots between G12 and both combined builds across 18
generated cases, then compared audio and state after run-ahead. A
deliberate change to battery RAM confirmed the final comparison catches
differences missed by the regular checkpoints. These tests cannot
establish hardware accuracy. In the trial data, `stock`
denotes that G12 control.

## Reproduce

Use the [build prerequisites](../README.md#build-and-play), Node,
Playwright, Chrome and the installed Firefox and WebKit engines. The
default commands use generated inputs only.

```sh
npm run profile:build
npm run profile:check
npm run profile:sample
npm run profile:bench
npm run profile:bench -- --blank --engines chrome,firefox,webkit
python3 lab/profile_report.py build/profile/mixed-simd-rewind.json
```

For the recorded runs use [local manifests](g1.md#private-inputs).
The full runs time every complete 100-frame block after warmup. The
mixed runs time frames 601–1,000. For Playwright engines installed in
`build/browsers`, set `export PLAYWRIGHT_BROWSERS_PATH="$PWD/build/browsers"`.

```sh
profile_replays() {
  command_name=$1
  shift
  npm run "$command_name" -- --manifest build/private/overall.json \
    --cases level1-win,two-player,password,boot-title --blocks all "$@"
}
profile_mixed_suite() {
  command_name=$1
  shift
  npm run "$command_name" -- --manifest build/private/manifest.json \
    --cases private-ntsc,cpu-loop,bus-copy,dma-stream,lo-tiles-ntsc,hi-modes-pal,raster-mix,brr "$@"
}
profile_replays profile:sample
profile_replays profile:sample --core
profile_mixed_suite profile:sample
profile_mixed_suite profile:sample --scalar
profile_replays profile:bench
profile_mixed_suite profile:bench
profile_mixed_suite profile:bench --blank --engines chrome,firefox,webkit
profile_replays profile:bench --blank
python3 lab/profile_report.py build/profile/full-*.json build/profile/mixed-*.json
```

Raw Chrome profiles stay in ignored subdirectories of `build/profile/`.
The next run with the same configuration replaces its report. The
[archived data](profile-data/) contains sample counts and timings
without ROMs, input paths, controller streams or private input hashes.
To inspect the archived profiles directly, run
`python3 lab/profile_report.py docs/profile-data/full-*.json docs/profile-data/mixed-*.json`.
