# G13 CPU access shortcuts

**G13 delivered 12.1% more throughput than G12 on the four Chrome replays.**
Time per emulated frame fell by 10.8%, saving 0.095 ms on average.
Across eight mixed workloads the SIMD gain was 7.6–9.5% in three desktop
browsers. The biggest improvements came from workloads that keep the
65C816 busy. Games that spend most of their time rendering may see little
benefit or a small slowdown.

## Build and play

```sh
npm run g13:build
npm run start:isolated
```

Open [the player](http://127.0.0.1:5197/) and select a local cartridge.
G13 is an opt-in preset like [G12](g12.md). The default build still
produces the original reference. Both G13 modules retain G12's player
interface, cartridge support, battery storage and version 3 state slots.
The [profile experiments](profile-results.md) for bulk snapshots and
forced blank remain separate. Rewind history stays enabled.

## What changed

The [patch](../patches/g13-access.patch) applies to a temporary source
tree. It introduces no game-specific assumptions or new persistent state.

- **Clock.** After pending DMA, CPU reads, writes and idle cycles check
  whether six or eight master clocks fit in the cached quiet interval.
  Landing exactly on the next event is safe because the event runs at
  the start of its tick. Reaching H=536 from below requires the ordinary
  path so the access incurs DRAM refresh. Both paths use one refresh
  predicate. Longer accesses, invalidated horizons and event crossings
  also go through the ordinary clock. The fast path reuses
  [clock_span](../core/quiet_clock.h) for the exact order of APU
  additions and automatic joypad timer updates.
- **Reads.** Inline the existing [page lookup](../core/bus_map.h) in
  the CPU path after DMA and timing. A mapped read applies the page
  mask and updates open bus. The same decoder serves untimed and DMA
  reads. Mixed pages still use register and cartridge decoding, including
  controller shifts and IRQ acknowledgement. Write routing is unchanged.

## Chrome replays

These are the [same four NTSC Lemmings recordings](overall-results.md)
on one Apple M1 Max. Each row pools two runs. Times are milliseconds
per emulated frame with SIMD, history and battery checks. Throughput gain
is the ratio of G12 time to G13 time minus one.

| Replay | G12 | G13 | Throughput gain | Faster blocks |
| --- | ---: | ---: | ---: | ---: |
| Level 1 win | 0.892 | 0.798 | +11.8% | 70/70 |
| Two players | 0.867 | 0.766 | +13.1% | 28/28 |
| Password | 0.801 | 0.695 | +15.2% | 24/24 |
| Boot and title | 0.891 | 0.799 | +11.5% | 112/112 |
| **Frame-weighted** | **0.879** | **0.784** | **+12.1%** | **234/234** |

The 95th percentile of 100-frame block means fell from 1.019 to 0.921 ms.
The two runs averaged 0.881 and 0.877 ms for G12 versus 0.785 and
0.784 ms for G13. Giving each recording equal weight yields +12.8%.
Boot and title supplied 48% of timed frames. These are multiple paths
through one title. [Replay timings](g13-data/chrome-full-simd.json)

## Mixed workloads

| Browser and module | G12 ms | G13 ms | G12 p95 | G13 p95 | Gain | Faster blocks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Chrome 159.0.8154.113 SIMD](g13-data/chrome-mixed-simd.json) | 0.781 | 0.726 | 1.100 | 1.113 | +7.6% | 43/64 |
| [Firefox 162.0 SIMD](g13-data/firefox-mixed-simd.json) | 0.896 | 0.823 | 1.210 | 1.190 | +8.9% | 44/64 |
| [WebKit 27.2 SIMD](g13-data/webkit-mixed-simd.json) | 0.731 | 0.668 | 1.030 | 1.040 | +9.5% | 41/64 |
| [Chrome 159.0.8154.113 scalar](g13-data/chrome-mixed-scalar.json) | 0.982 | 0.929 | 1.545 | 1.539 | +5.8% | 46/64 |
| [Firefox 162.0 scalar](g13-data/firefox-mixed-scalar.json) | 1.135 | 1.059 | 1.700 | 1.710 | +7.1% | 41/64 |
| [WebKit 27.2 scalar](g13-data/webkit-mixed-scalar.json) | 0.949 | 0.883 | 1.490 | 1.500 | +7.5% | 43/64 |

The mixed suite gives equal weight to seven generated programs and a
Level 1 excerpt. Here is the SIMD throughput change for each case.

| Workload | Chrome | Firefox | WebKit |
| --- | ---: | ---: | ---: |
| Level 1 excerpt | +14.9% | +15.7% | +20.1% |
| CPU loop | +24.3% | +21.7% | +22.8% |
| Memory copy | +16.5% | +22.1% | +21.1% |
| Continuous DMA | +0.8% | −1.9% | +1.3% |
| NTSC tiles | −0.9% | +0.4% | −1.6% |
| PAL modes | −1.1% | −3.1% | −1.6% |
| Raster effects | −0.7% | +0.8% | −0.5% |
| BRR audio | +13.1% | +17.9% | +20.4% |

The CPU loop result in Chrome varied substantially. G12 averaged about
0.805 and 0.726 ms in the two runs, while G13 averaged 0.617 and 0.614.
The second run alone gives an 18% gain. The graphics tests spend much
of their time drawing and waiting for interrupts. G13 has fewer CPU
accesses to accelerate there. Mixed p95 increased slightly in Chrome
and WebKit with SIMD. Two runs cannot resolve every small change.

## Verification

- The [native comparison](../checks/shortcuts.py) matched 37,874,612
  bytes across 440,638 timed CPU bus accesses. It compares cycle counts,
  addresses, values, open bus, CPU state, DMA requests, H/V positions,
  cached event boundaries, IRQ state, joypad timers and the exact APU
  phase. The [edge cases](../checks/shortcuts.c) cover refresh, HDMA,
  IRQ reprogramming, controller reads, VBlank, short and long lines,
  both FastROM settings and page edges on all four mappers. The
  [instruction tests](../checks/interpreter.c) include every opcode,
  width changes, RAM execution and a DMA rewrite before a fetch.
- The [Wasm checks](../checks/shortcuts.js) compare every frame for
  19 generated cases on each module, including battery changes, WRAM,
  frame dimensions, pixels and PCM. The players exchange save states
  and continue from the same point. Four longer runs compare every
  stereo sample over 1,200 consecutive frames of BRR playback without
  periodic snapshots, covering PAL and NTSC on both builds.
- All 58 G13 Node tests passed. Chrome, Firefox and WebKit passed the
  [player checks](../checks/compatibility-browser.js) in the SIMD worker
  and scalar main-thread configurations, including cartridge replacement,
  unsupported board handling and state restoration.
- All benchmark checks matched at every 100-frame boundary including
  warmup, covering WRAM, normalized RGBA, sample counts and PCM. Final
  serialized states matched after every run. This establishes parity
  with G12 on the tested paths. Existing [hardware accuracy limits](g12-results.md)
  still apply.

The standalone G13 site matched the benchmark site byte for byte.
Both G12 control binaries matched the [profiled release](profile-results.md).
On WASI Clang 21.1.8 each G13 module grew by 872 bytes. SIMD went from
136,341 to 137,213 bytes and scalar from 133,533 to 134,405. Brotli
size rose by 115 bytes for SIMD and 187 for scalar.

## Reproduce the comparison

Use the [build prerequisites](../README.md#build-and-play), a native C
compiler, Node, Playwright and installed browsers. The pair build writes
the release to `build/g13/site` and the control to `build/g13/g12`,
leaving `build/site` alone. Serve only the desired site directory.
Use the following commands for generated inputs.

```sh
npm run g13:pair
npm run g13:check
RIPPLE_ENGINES=chrome,firefox,webkit npm run g13:browser
npm run g13:bench -- --engines chrome,firefox,webkit
npm run g13:bench -- --engines chrome,firefox,webkit --scalar
```

For engines installed in `build/browsers`, first run
`export PLAYWRIGHT_BROWSERS_PATH="$PWD/build/browsers"`.
To reproduce the recorded comparisons, use [local manifests](g1.md#private-inputs).

```sh
npm run g13:bench -- --manifest build/private/overall.json \
  --cases level1-win,two-player,password,boot-title --blocks all
benchmark_g13_mix() {
  npm run g13:bench -- --engines chrome,firefox,webkit "$@" \
    --manifest build/private/manifest.json \
    --cases private-ntsc,cpu-loop,bus-copy,dma-stream,lo-tiles-ntsc,hi-modes-pal,raster-mix,brr
}
benchmark_g13_mix
benchmark_g13_mix --scalar
```

The [benchmark](../lab/bench.js) uses a fresh page for each case and
repetition, 600 warmup frames per player and two repetitions. It alternates
the players every 100 frames and reverses the order on the second run.
The full runs measure all complete blocks after warmup, 23,400 frames
per player in total. The mixed suite measures frames 601–1,000 per run,
6,400 frames per player in each browser and module configuration.
Timings include audio generation, history and battery checks with
run-ahead off. They exclude loading, verification, worker messaging,
display and audio delivery. The console still runs at the regional rate.
These desktop measurements do not predict phone performance.

Reports in `build/g13/` use `stock` for the matched G12 control.
Rerunning the same browser, suite and module replaces its report.
[Archived measurements](g13-data/) omit private input hashes and paths.
