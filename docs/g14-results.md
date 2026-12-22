# G14 Bulk rewind snapshots

**G14 adds 2.6% throughput over G13 on four Chrome replays with history
enabled.** Saving a state is much less frequent than drawing a frame.
Normal playback records the first frame and then every 30 NTSC or 25 PAL
frames. One-frame run-ahead also saves and restores on every frame, so it
benefits more from faster saves.

## What changed

The [G14 writer](../patches/g14-snapshots.patch) borrows the player's
existing staging buffer. It writes WRAM, audio RAM, cartridge RAM and
other byte arrays in bulk. It also copies 16-bit arrays such as VRAM
directly on little-endian targets including Wasm. Other targets retain
the explicit low-byte-first word loop. The original state traversal
still defines the field order.

The size query counts bytes without allocating or filling a temporary
state. The [player](../core/playback.h) caches the length for the loaded
cartridge and checks space for the host data before saving. Scalar fields
and arrays respect the caller's capacity. The writer checks array sizes
before multiplication and returns zero on overflow. Failed saves never
enter the player's history. Successful saves keep the version 3 header,
sample phase, DSP history and both video fields. The load path is unchanged.

Both SIMD and scalar builds use this writer for rewind, manual saves and
run-ahead. There are still 16 rewind slots. JavaScript copies each state
to retain it across later writes. Rewind duration, retained state sizes,
storage keys, compatibility rules and console speed stay the same.

## Normal playback

G14 retains the [G13 clock and read shortcuts](g13-results.md).
We rebuilt both G13 controls and verified that they matched the previous
release byte for byte. All timings below use an Apple M1 Max. Each
throughput gain is the ratio of G13 time to G14 time minus one.

| Chrome SIMD | G13 ms | G14 ms | Throughput gain | Faster blocks |
| --- | ---: | ---: | ---: | ---: |
| Level 1 win | 0.7964 | 0.7765 | +2.6% | 67/70 |
| Two players | 0.7696 | 0.7461 | +3.2% | 28/28 |
| Password | 0.6963 | 0.6833 | +1.9% | 21/24 |
| Boot and title | 0.7944 | 0.7747 | +2.5% | 106/112 |
| **Frame-weighted** | 0.7820 | 0.7624 | +2.6% | 222/234 |

The [four NTSC recordings](g14-data/chrome-full-simd.json) cover one title,
Lemmings. Boot and title supplied 48% of measured frames. The overall
result weights each frame equally. Giving the recordings equal weight
also yields 2.6%. Mean frame time fell by 0.0195 ms, or 2.5%. The two
runs averaged 0.7816 and 0.7823 ms for G13, 0.7623 and 0.7626 ms for
G14. The 95th percentile of 100-frame block means fell from 0.915 to
0.895 ms/frame.

| Browser and module | G13 ms | G14 ms | G13 p95 | G14 p95 | Gain | Faster blocks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Chrome 159.0.8154.113 SIMD](g14-data/chrome-mixed-simd.json) | 0.7248 | 0.7065 | 1.112 | 1.087 | +2.6% | 60/64 |
| [Firefox 162.0 SIMD](g14-data/firefox-mixed-simd.json) | 0.8223 | 0.8055 | 1.200 | 1.170 | +2.1% | 41/64 |
| [WebKit 27.2 SIMD](g14-data/webkit-mixed-simd.json) | 0.6689 | 0.6525 | 1.050 | 1.020 | +2.5% | 50/64 |
| [Chrome 159.0.8154.113 scalar](g14-data/chrome-mixed-scalar.json) | 0.9268 | 0.9093 | 1.542 | 1.527 | +1.9% | 56/64 |
| [Firefox 162.0 scalar](g14-data/firefox-mixed-scalar.json) | 1.0645 | 1.0356 | 1.700 | 1.670 | +2.8% | 46/64 |
| [WebKit 27.2 scalar](g14-data/webkit-mixed-scalar.json) | 0.8833 | 0.8675 | 1.490 | 1.480 | +1.8% | 47/64 |

The mixed suite gives equal weight to CPU, copy, DMA, NTSC tiles, PAL
modes, raster effects, BRR audio and a Level 1 excerpt. Times and p95
are milliseconds per frame. Of the 48 case averages, 47 improved. The Level 1
excerpt in Firefox SIMD was 0.8% slower. Two runs cannot resolve every
small change. These are uncapped desktop measurements. They exclude loading,
worker messaging, display, storage and audio delivery.

## Checkpoint and run-ahead costs

Each pair shows G13 → G14. At 8 KiB of SRAM the full snapshot cost
fell by 0.53–0.61 ms. Dividing by 30 NTSC frames gives roughly
0.018–0.020 ms per frame, close to the observed replay saving. The
fixed-frame tests use a different input, so this is a scale check.
The test program’s state remains 1,293,262 bytes with 8 KiB of SRAM and 1,809,358
bytes with 512 KiB.

| Browser | SRAM | Serialize ms | Snapshot ms | Snapshot speedup | Run-ahead ms/frame | Run-ahead gain |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Chrome](g14-data/chrome-snapshots.json) | 8 KiB | 0.5627 → 0.0311 | 0.6944 → 0.1645 | 4.22× | 2.4509 → 1.6484 | +48.7% |
| [Chrome](g14-data/chrome-snapshots.json) | 512 KiB | 1.6577 → 0.0431 | 1.8492 → 0.2247 | 8.23× | 5.4975 → 2.9997 | +83.3% |
| [Firefox](g14-data/firefox-snapshots.json) | 8 KiB | 0.6141 → 0.0281 | 0.7750 → 0.1656 | 4.68× | 2.6219 → 2.0312 | +29.1% |
| [Firefox](g14-data/firefox-snapshots.json) | 512 KiB | 1.7531 → 0.0437 | 1.9422 → 0.2359 | 8.23× | 5.3875 → 3.5781 | +50.6% |
| [WebKit](g14-data/webkit-snapshots.json) | 8 KiB | 0.5766 → 0.0344 | 0.6375 → 0.0859 | 7.42× | 2.3359 → 1.7766 | +31.5% |
| [WebKit](g14-data/webkit-snapshots.json) | 512 KiB | 1.7125 → 0.0437 | 1.8016 → 0.1313 | 13.73× | 4.9594 → 3.2359 | +53.3% |

The [focused benchmark](../lab/snapshots.js) uses the generated NTSC
video-switch program with 8 KiB and 512 KiB of cartridge RAM. Each
browser uses one fresh page per size with the two SIMD players.
After 200 warmup frames and a warmup block per operation, ten timed
blocks alternate player order. Each block contains 64 operations. A
full serialized state comparison after each block checks both players.

- **Serialize** repeats the Wasm save at a fixed frame.
- **Snapshot** includes the JavaScript copy and retains the latest
  16 snapshots. Repeating saves on one frame isolates checkpoint cost.
  Actual playback spreads allocations and garbage collection over time.
- **Run-ahead** measures a committed frame with history, battery checks,
  one predicted frame and rollback. It includes the cost of emulating
  the extra frame. This option is off in the normal playback benchmark.

## Verification

- The [native tests](../checks/snapshots.c) compare the bounded writer
  byte for byte with the original serializer at ten cartridge RAM sizes
  from zero through 512 KiB. They check unaligned word writes, exact-fit
  output, insufficient space, guard bytes and oversized word counts.
- The [Wasm tests](../checks/snapshots.js) exchange states in both
  directions between G13 and G14 on 19 generated cases per module.
  They compare state bytes, PCM after restore, run-ahead, battery data
  after cartridge changes, and size-only queries. Saves within the
  tests did not grow G14's linear memory. With maximum cartridge RAM,
  both PAL and NTSC tests fill the history past capacity, rewind all
  16 retained checkpoints and branch to a new timeline.
- All 57 Node checks passed. The paired browser timings matched WRAM,
  normalized RGBA, sample counts and PCM after every 100-frame block,
  including warmup. Final serialized states matched after every run.
- Chrome, Firefox and WebKit passed the playback checks in all three
  scheduling configurations, including rewind, state and battery reload,
  replay, frame stepping, one-frame prediction and speed changes.
- In a separate Chrome session with a mobile viewport on the server
  machine, a G13 state saved through the LAN HTTPS URL loaded in G14
  after refreshing at the same origin. A new G14 save at frame 113
  survived a rewind to frame 90 and restored to 113. Both served Wasm
  files matched the benchmark binaries. A separate physical device and
  its certificate trust settings were not tested.

G14 adds 705 bytes per module using WASI Clang 21.1.8. The SIMD player
is 137,918 bytes, 35,362 with Brotli (+280 compressed bytes). Scalar is
135,110 bytes, 34,396 with Brotli (+327 compressed bytes).

## Reproduce

Follow the [build instructions](../README.md#build-and-play). Use
`npm run g14:build` for the standalone site. The following comparison
commands build to `build/g14/g13` and `build/g14/site` and leave
`build/site` untouched. They use generated inputs, a native C compiler,
Node, Playwright and installed browser engines. If the engines are in
`build/browsers`, set `export PLAYWRIGHT_BROWSERS_PATH="$PWD/build/browsers"`.

```sh
npm run g14:pair
npm run g14:check
RIPPLE_ENGINES=chrome,firefox,webkit npm run g14:browser
RIPPLE_ENGINES=chrome,firefox,webkit npm run g14:snapshots
npm run g14:bench -- --engines chrome,firefox,webkit
npm run g14:bench -- --engines chrome,firefox,webkit --scalar
```

To match the recorded comparisons, use the [local recording format](g1.md#private-inputs).

```sh
npm run g14:bench -- --manifest build/private/overall.json \
  --cases level1-win,two-player,password,boot-title --blocks all
benchmark_g14_mix() {
  npm run g14:bench -- --engines chrome,firefox,webkit "$@" \
    --manifest build/private/manifest.json \
    --cases private-ntsc,cpu-loop,bus-copy,dma-stream,lo-tiles-ntsc,hi-modes-pal,raster-mix,brr
}
benchmark_g14_mix
benchmark_g14_mix --scalar
```

The [paired benchmark](../lab/bench.js) runs each case twice on fresh
pages. It alternates players every 100 frames and reverses the order on
the second run. After 600 warmup frames per run the full comparison uses
all complete blocks, totaling 23,400 measured frames per player. The
mixed tests use frames 601–1,000 for 6,400 measured frames per player
and configuration. History and battery checks are active. In the
[archived data](g14-data/) the normal playback control is named `stock`
and refers to G13. Local reports under `build/g14` include input hashes
that the published copies omit. Rerunning a configuration replaces its
local report.
