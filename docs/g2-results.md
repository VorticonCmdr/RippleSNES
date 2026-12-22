# G2 measurements

**Use direct CPU and SPC700 bindings for the next performance experiments.**
They won all 96 paired blocks in the three-engine comparison and raised
throughput by 2.6% in Chrome, 5.1% in Firefox and 2.0% in WebKit. They
also cut the module from 98,351 to 85,793 bytes, saving 318 bytes after
Brotli. Select them with `python3 build.py --variant direct`. The default
site and G1 retain the original callbacks for reproducible comparisons.

Combining direct calls with PGO gave Chrome the highest throughput,
9.8% above stock. The same build lost every block of the PAL mode test
in Firefox and WebKit, trailing stock by 2.9% and 1.6% respectively.
Keep it optional. Training on two synthetic programs gives limited
coverage, and this experiment used one desktop CPU and a single private
title in the timing set. A wider corpus and physical phones and tablets
would help establish how well these results generalize.

## Verification

The 13 builds each passed the cartridge tests and 192 generated frames
across eight programs. Each diagnostic module matched the native state,
video and audio. Each release module independently matched WRAM, RGBA,
sample count and PCM. Private replay validation covered 600 PAL boot
frames and 4,118 NTSC frames. A separate 24-frame browser recording
also matched across all builds. This tests agreement with the pinned
LakeSnes implementation. Hardware accuracy is a separate question.

The deliberate release-only pixel mismatch reduced to byte 11 at frame
four with one nonzero input. The original G1 diagnostic injection still
passed. The layout and direct-pgo builds also passed the player tests with
both optional hardware changes enabled.

In a short Chrome player check with direct calls, the desktop and phone
viewports reached 50.5 and 50.4 PAL fps and 60.4 and 60.5 NTSC fps.
After priming, the ExHiROM sample had 68 and 65 canvas updates, zero
and three coalesced frames, 2.1 and 2.0 ms total canvas write time and
zero audio underruns. A separate direct-pgo smoke test during other
verification work also passed regional pacing and recorded zero
underruns, with 12 desktop and zero phone frames coalesced. The phone
viewport emulates touch and screen size on the same desktop CPU.

## Chrome compiler comparison

The first pass tested 12 builds. The second pass added `direct-pgo` to
test whether the two most promising changes worked together. All 12
release hashes matched after rebuilding the matrix. Each pass has its
own stock timings. Use the same pass for both sides of a comparison.

| Variant | Wasm B | Brotli B | Indirect sites | Instantiate first / median ms | Load median ms | Mean ms/frame | p95 | Throughput | Wins |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| stock | 98,351 | 22,631 | 695 | 0.6 / 0.60 | 0.70 | 3.497 | 4.350 | — | — |
| os | 87,115 | 21,001 | 642 | 0.4 / 0.40 | 0.60 | 3.811 | 4.839 | -8.2% | 0/32 |
| oz | 71,724 | 20,399 | 343 | 0.4 / 0.40 | 0.60 | 3.794 | 4.830 | -7.8% | 0/32 |
| lto | 97,455 | 22,514 | 695 | 0.6 / 0.40 | 0.50 | 3.541 | 4.454 | -1.2% | 7/32 |
| thin | 98,417 | 22,567 | 695 | 0.8 / 0.40 | 0.60 | 3.546 | 4.451 | -1.4% | 7/32 |
| cpu | 93,840 | 22,534 | 420 | 0.5 / 0.40 | 0.65 | 3.479 | 4.312 | +0.5% | 24/32 |
| spc | 90,304 | 22,398 | 275 | 0.5 / 0.40 | 0.60 | 3.455 | 4.328 | +1.2% | 31/32 |
| direct | 85,793 | 22,313 | 0 | 0.4 / 0.45 | 0.60 | 3.414 | 4.272 | +2.5% | 32/32 |
| layout | 97,864 | 22,561 | 695 | 0.5 / 0.45 | 0.60 | 3.437 | 4.328 | +1.8% | 32/32 |
| direct-lto | 115,039 | 24,109 | 0 | 0.5 / 0.50 | 0.55 | 3.449 | 4.361 | +1.4% | 26/32 |
| pgo | 103,302 | 23,573 | 690 | 1.2 / 0.50 | 0.70 | 3.289 | 4.337 | +6.3% | 32/32 |
| wasm-opt | 85,983 | 21,790 | 692 | 0.4 / 0.55 | 0.60 | 3.490 | 4.379 | +0.2% | 18/32 |

Clang kept all 695 indirect call sites under full and ThinLTO. Direct
bindings removed every site. Adding full LTO to those bindings increased
size and lost some of their speed advantage. Changing the data layout
alone won all 32 blocks, with a small gain overall. It deserves another
look when testing bus access. Binaryen reduced size with little effect
on mean speed. The smallest build, Oz, saved 2,232 Brotli bytes and lost
all 32 blocks to stock.

## Three-engine comparison

The combined module is 89,796 bytes, or 23,076 bytes with Brotli, and
has zero indirect call sites. Compared with stock it saves 8,555 bytes
uncompressed and costs 445 extra bytes compressed.

| Engine | Variant | Instantiate first / median ms | Load median ms | Mean ms/frame | p95 | Throughput | Wins |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome | stock | 0.7 / 0.55 | 0.80 | 3.484 | 4.392 | — | — |
| Chrome | direct | 0.3 / 0.35 | 0.70 | 3.396 | 4.244 | +2.6% | 32/32 |
| Chrome | pgo | 0.3 / 0.35 | 0.60 | 3.281 | 4.413 | +6.2% | 27/32 |
| Chrome | direct-pgo | 0.3 / 0.50 | 0.85 | 3.172 | 4.193 | +9.8% | 32/32 |
| Firefox | stock | 4.0 / 2.00 | 1.00 | 3.841 | 4.730 | — | — |
| Firefox | direct | 1.0 / 1.00 | 0.00 | 3.655 | 4.620 | +5.1% | 32/32 |
| Firefox | pgo | 1.0 / 1.50 | 0.00 | 3.756 | 4.890 | +2.3% | 24/32 |
| Firefox | direct-pgo | 1.0 / 2.50 | 0.00 | 3.698 | 4.810 | +3.9% | 24/32 |
| WebKit | stock | 1.0 / 1.00 | 0.50 | 3.405 | 4.280 | — | — |
| WebKit | direct | 0.0 / 1.00 | 0.50 | 3.340 | 4.180 | +2.0% | 32/32 |
| WebKit | pgo | 1.0 / 0.50 | 1.00 | 3.353 | 4.330 | +1.5% | 24/32 |
| WebKit | direct-pgo | 2.0 / 1.00 | 1.00 | 3.305 | 4.250 | +3.0% | 24/32 |

### Per workload

Columns show ms/frame. Throughput and wins compare direct-pgo with stock.

| Engine | Workload | Stock | Direct | PGO | Direct + PGO | Throughput | Wins |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome | lo-tiles-ntsc | 3.798 | 3.724 | 3.454 | 3.403 | +11.6% | 8/8 |
| Chrome | hi-modes-pal | 4.329 | 4.243 | 4.372 | 4.130 | +4.8% | 8/8 |
| Chrome | noise | 1.796 | 1.724 | 1.632 | 1.572 | +14.2% | 8/8 |
| Chrome | private-ntsc | 4.011 | 3.894 | 3.668 | 3.583 | +12.0% | 8/8 |
| Firefox | lo-tiles-ntsc | 4.090 | 3.886 | 3.991 | 3.946 | +3.6% | 8/8 |
| Firefox | hi-modes-pal | 4.663 | 4.363 | 4.870 | 4.801 | -2.9% | 0/8 |
| Firefox | noise | 2.133 | 2.009 | 1.855 | 1.787 | +19.3% | 8/8 |
| Firefox | private-ntsc | 4.479 | 4.361 | 4.307 | 4.258 | +5.2% | 8/8 |
| WebKit | lo-tiles-ntsc | 3.655 | 3.596 | 3.511 | 3.489 | +4.8% | 8/8 |
| WebKit | hi-modes-pal | 4.174 | 4.106 | 4.319 | 4.241 | -1.6% | 0/8 |
| WebKit | noise | 1.774 | 1.720 | 1.636 | 1.586 | +11.8% | 8/8 |
| WebKit | private-ntsc | 4.019 | 3.937 | 3.947 | 3.905 | +2.9% | 8/8 |

## Method and limits

Apple M1 Max, Wasm Clang 21.1.8, Apple Clang 21.0.0, Binaryen 132,
Node 25.6.1 and Playwright 1.66.0. Headless Chrome 159.0.8154.113,
Firefox 162.0 and WebKit 27.2 ran serially. The baseline uses
the same loader and O3 interpreter as G1. The Mode 1 and event-clock
patches stayed off throughout the timed experiments.

- The generated workloads exercise tiles, DMA and HDMA on NTSC LoROM,
  mode changes on PAL HiROM, and a noise program on the SPC700. The
  private NTSC run starts at power-on and samples only the first 1,000
  frames of a longer recording. Neither of the two training ROMs appears
  in the timed set. See the [build and training guide](g2.md).
- Each variant starts fresh twice per workload. The second run reverses
  initialization order. Execution rotates each 100-frame block. Discard
  600 warmup frames per run, then time four blocks, including emulation,
  RGBA conversion and PCM output. Outside the timer compare all WRAM,
  video, audio and sample count against stock at each block boundary.
- Each variant contributes 800 timed frames per workload. Equal-workload
  and frame-weighted means therefore coincide. Throughput change is
  stock mean time divided by candidate mean time minus one. Wins count
  faster matching blocks. p95 uses nearest rank on block averages. With
  eight observations per workload, the workload p95 is the slowest block.
  These data describe throughput. Individual frame latency and small
  differences need more samples.
- Instantiation starts with decoded bytes and includes compilation and
  instance creation. First use is a startup proxy in a running browser.
  Medians cover eight instances and may include compiler cache hits.
  Load includes the ROM copy, initialization and mapper and region checks.
  Timer rounding can give zero for short operations. Network transfer,
  browser launch and first paint are outside these measurements.
- All variants reached the same maximum observed linear memory after
  loading, 12,845,056 bytes. This excludes browser and JIT memory.
  Indirect sites count static `call_indirect` instructions in the stripped
  module via llvm-objdump. Actual executions depend on the cartridge.
  Brotli uses Node's default compression settings.

The [build metadata](g2-data/matrix.json) includes release and diagnostic
hashes, compiler settings and training digests. The [raw block timings](g2-data/timings.csv)
and [per-workload statistics](g2-data/summary.csv) omit private input
digests. The first stage is labeled `screen` and the repeat `final`.
