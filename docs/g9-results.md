# G9 CPU interpreter measurements

**Use the original opcode switch in groups of up to eight instructions.**
This improved throughput by 4.6–5.3% over G8 fast on the five-workload
comparison and won 95 of 120 matched blocks. The corresponding scalar
build gained 2.6–4.1%. The [paired preset](g9.md) is available with
`python3 build.py --interpreter batch`. The stock build remains the
default reference.

| Browser | Batch vs fast | Wins | Loop vs fast | Scalar-batch vs scalar-fast | Batch vs fast on private NTSC | Batch vs stock |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome 159.0.8154.113 | +4.8% | 35/40 | +2.1% | +3.6% | +2.7% | 3.82× |
| Firefox 162.0 | +5.3% | 30/40 | +4.1% | +4.1% | +3.6% | 3.71× |
| WebKit 27.2 | +4.6% | 30/40 | +2.0% | +2.6% | +1.9% | 3.96× |

The memory-copy loop gained 9.9–11.0% and the self-modifying program
gained 5.6–7.7%. The WAI-heavy renderer was effectively flat, with
changes between −0.5% and +0.0%. The grouped interpreter saves work
while the CPU is running. G8 already batches idle waits.

The continuous loop was competitive on the private replay, including
a small lead in Firefox. Its advantage on the register loop varied by
engine. The bounded version led on average in every engine, with a cost
of 2,579 more raw bytes and 181 more compressed bytes over G8 fast.
Keep both available for comparison. These gains affect uncapped
emulation throughput. Playback stays at the regional rate.

## Five-workload comparison

The controls are fast for SIMD and scalar-fast for scalar builds.
All frame times and p95 values are milliseconds. The workload table
gives individual means and SIMD gains over fast.

| Engine | Build | Compile first / median ms | Instantiate median ms | Load median ms | Mean ms/frame | p95 | Gain vs G8 | Wins vs G8 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome | stock | 1.30 / 0.60 | 0.00 | 0.65 | 2.650 | 4.222 | — | — |
| Chrome | fast | 0.40 / 0.40 | 0.00 | 0.70 | 0.727 | 0.805 | — | — |
| Chrome | scalar-fast | 0.30 / 0.45 | 0.00 | 0.70 | 0.898 | 1.271 | — | — |
| Chrome | batch | 0.30 / 0.30 | 0.20 | 0.70 | 0.694 | 0.782 | +4.8% | 35/40 |
| Chrome | scalar-batch | 0.70 / 0.50 | 0.05 | 0.70 | 0.866 | 1.254 | +3.6% | 33/40 |
| Chrome | loop | 0.30 / 0.30 | 0.00 | 0.70 | 0.712 | 0.785 | +2.1% | 33/40 |
| Chrome | scalar-loop | 0.40 / 0.65 | 0.05 | 0.70 | 0.881 | 1.258 | +1.8% | 33/40 |
| Firefox | stock | 3.00 / 1.50 | 0.00 | 0.00 | 3.069 | 4.660 | — | — |
| Firefox | fast | 1.00 / 1.00 | 0.00 | 0.00 | 0.871 | 1.010 | — | — |
| Firefox | scalar-fast | 1.00 / 1.00 | 0.00 | 1.00 | 1.072 | 1.510 | — | — |
| Firefox | batch | 1.00 / 1.00 | 0.00 | 0.50 | 0.828 | 0.940 | +5.3% | 30/40 |
| Firefox | scalar-batch | 1.00 / 1.00 | 0.00 | 0.00 | 1.030 | 1.460 | +4.1% | 33/40 |
| Firefox | loop | 2.00 / 2.00 | 0.00 | 0.00 | 0.837 | 0.960 | +4.1% | 29/40 |
| Firefox | scalar-loop | 2.00 / 2.50 | 0.00 | 0.50 | 1.044 | 1.440 | +2.7% | 30/40 |
| WebKit | stock | 1.00 / 1.00 | 0.00 | 0.50 | 2.605 | 4.230 | — | — |
| WebKit | fast | 1.00 / 0.50 | 0.00 | 1.00 | 0.689 | 0.830 | — | — |
| WebKit | scalar-fast | 1.00 / 0.50 | 0.00 | 1.00 | 0.865 | 1.310 | — | — |
| WebKit | batch | 1.00 / 0.50 | 1.00 | 1.00 | 0.658 | 0.810 | +4.6% | 30/40 |
| WebKit | scalar-batch | 1.00 / 0.00 | 0.00 | 1.00 | 0.842 | 1.300 | +2.6% | 28/40 |
| WebKit | loop | 1.00 / 1.00 | 0.00 | 0.00 | 0.675 | 0.820 | +2.0% | 29/40 |
| WebKit | scalar-loop | 0.00 / 0.50 | 1.00 | 1.00 | 0.858 | 1.290 | +0.8% | 23/40 |

| Engine | Program | Stock | Fast | Batch | Loop | Scalar-fast | Scalar-batch | Scalar-loop | Batch vs fast | Loop vs fast |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome | cpu-loop | 1.828 | 0.721 | 0.701 | 0.693 | 0.720 | 0.698 | 0.692 | +2.9% | +4.1% |
| Chrome | bus-copy | 1.885 | 0.789 | 0.715 | 0.774 | 0.792 | 0.729 | 0.772 | +10.3% | +1.8% |
| Chrome | ram-code | 1.795 | 0.773 | 0.720 | 0.760 | 0.778 | 0.725 | 0.759 | +7.4% | +1.7% |
| Chrome | lo-tiles-ntsc | 3.739 | 0.557 | 0.560 | 0.561 | 0.956 | 0.960 | 0.963 | -0.5% | -0.6% |
| Chrome | private-ntsc | 4.003 | 0.797 | 0.775 | 0.775 | 1.243 | 1.218 | 1.220 | +2.7% | +2.8% |
| Firefox | cpu-loop | 2.375 | 0.878 | 0.841 | 0.820 | 0.877 | 0.846 | 0.839 | +4.3% | +7.0% |
| Firefox | bus-copy | 2.349 | 0.996 | 0.897 | 0.954 | 0.999 | 0.911 | 0.960 | +11.0% | +4.5% |
| Firefox | ram-code | 2.083 | 0.939 | 0.889 | 0.905 | 0.954 | 0.900 | 0.921 | +5.6% | +3.7% |
| Firefox | lo-tiles-ntsc | 4.090 | 0.584 | 0.584 | 0.588 | 1.062 | 1.062 | 1.065 | +0.0% | -0.6% |
| Firefox | private-ntsc | 4.449 | 0.961 | 0.927 | 0.921 | 1.470 | 1.432 | 1.435 | +3.6% | +4.3% |
| WebKit | cpu-loop | 1.769 | 0.671 | 0.650 | 0.655 | 0.669 | 0.659 | 0.658 | +3.3% | +2.5% |
| WebKit | bus-copy | 1.857 | 0.733 | 0.666 | 0.723 | 0.729 | 0.669 | 0.724 | +9.9% | +1.4% |
| WebKit | ram-code | 1.745 | 0.720 | 0.669 | 0.693 | 0.721 | 0.676 | 0.699 | +7.7% | +4.0% |
| WebKit | lo-tiles-ntsc | 3.647 | 0.503 | 0.504 | 0.502 | 0.935 | 0.951 | 0.951 | -0.2% | +0.0% |
| WebKit | private-ntsc | 4.008 | 0.816 | 0.801 | 0.801 | 1.269 | 1.256 | 1.258 | +1.9% | +1.9% |

## Initial Chrome comparison

The first comparison used cpu-loop, bus-copy, ram-code and the private
NTSC replay. The 256-function table lost 11.5% and the five specialized
tables lost 10.9%. Neither won a matched block. The five switches were
closer at −0.9%, with 66,139 extra bytes. Compiling CPU and bus together
made little difference with or without batching.

Predecoding improved upon the five function tables but still lost 6.4%
to fast. Caching groups brought the deficit down to 0.8%. Executing the
original switch in short groups gained 5.5% without a cache. The follow-up
compared that approach with a continuous switch loop and tested the
corresponding scalar fallbacks.

| Build | Compile first / median ms | Instantiate median ms | Load median ms | Mean ms/frame | p95 | Gain vs G8 | Wins vs G8 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| stock | 0.80 / 0.80 | 0.00 | 0.70 | 2.375 | 4.222 | — | — |
| fast | 0.40 / 0.35 | 0.00 | 0.70 | 0.771 | 0.833 | — | — |
| scalar-fast | 0.40 / 0.35 | 0.05 | 0.75 | 0.883 | 1.300 | — | — |
| table | 0.30 / 0.35 | 0.10 | 0.70 | 0.871 | 0.932 | -11.5% | 0/32 |
| modes | 0.80 / 0.50 | 0.10 | 0.65 | 0.778 | 0.850 | -0.9% | 8/32 |
| handlers | 0.60 / 0.60 | 0.10 | 0.70 | 0.866 | 0.922 | -10.9% | 0/32 |
| decoded | 0.70 / 0.60 | 0.10 | 0.75 | 0.824 | 0.885 | -6.4% | 0/32 |
| batch | 0.30 / 0.35 | 0.10 | 0.60 | 0.731 | 0.815 | +5.5% | 31/32 |
| block | 0.50 / 0.90 | 0.10 | 0.70 | 0.777 | 0.862 | -0.8% | 12/32 |
| unity | 0.20 / 0.30 | 0.10 | 0.65 | 0.775 | 0.844 | -0.5% | 14/32 |
| unity-batch | 0.40 / 0.40 | 0.00 | 0.65 | 0.732 | 0.815 | +5.4% | 32/32 |
| scalar-unity | 0.30 / 0.60 | 0.10 | 0.75 | 0.884 | 1.280 | -0.2% | 11/32 |

## Compilation and memory

Generation and release compile/link times are single wall-clock samples
from the serial build, excluding the diagnostic binary. Generation
includes transforming the temporary C source. The build always starts
from a clean source copy. Brotli uses Node defaults. Indirect call counts
are static sites from llvm-objdump.

| Build | Generate ms | Compile and link s | Wasm bytes | Brotli bytes | Indirect calls |
| --- | ---: | ---: | ---: | ---: | ---: |
| stock | 0.0 | 1.442 | 98,351 | 22,631 | 695 |
| fast | 0.0 | 1.861 | 101,066 | 27,980 | 0 |
| scalar-fast | 0.0 | 1.700 | 98,258 | 26,998 | 0 |
| table | 1.4 | 1.982 | 125,982 | 29,104 | 1 |
| modes | 6.6 | 2.166 | 167,205 | 31,562 | 0 |
| handlers | 8.5 | 3.024 | 327,993 | 34,278 | 1 |
| decoded | 8.0 | 3.027 | 328,153 | 34,484 | 1 |
| batch | 0.7 | 1.850 | 103,645 | 28,161 | 0 |
| block | 7.6 | 3.034 | 328,710 | 34,538 | 2 |
| unity | 0.8 | 1.796 | 103,699 | 28,205 | 0 |
| unity-batch | 1.3 | 1.798 | 106,278 | 28,270 | 0 |
| scalar-unity | 1.0 | 1.656 | 100,891 | 27,293 | 0 |
| loop | 0.8 | 1.854 | 101,243 | 28,108 | 0 |
| scalar-batch | 0.8 | 1.700 | 100,837 | 27,153 | 0 |
| scalar-loop | 0.8 | 1.694 | 98,435 | 27,007 | 0 |

Peak observed Wasm linear memory was 12,845,056 bytes for stock and
12,910,592 bytes for the compact variants. It stayed constant between
load and the last timed block. The two caches each add 1,024 entries
of 12 bytes on wasm32, which fit inside the allocated pages in these
runs. Code, browser and JIT allocations are outside this measurement.
Predecode happens during emulation. The player never generates new
machine code or a per-ROM module.

## Correctness and cache behavior

All nine interpreter strategies matched 11,857,420 bytes of native
trace data each. This included 274,910 CPU bus accesses, 2,560 opcode
cases, six warmed-PC checks and six uninterrupted frames. The cases
cover every opcode in the four native width combinations and emulation
mode, with and without a wrapping fetch. DMA replaced an opcode during
a timed fetch, after a handler had already been cached for that PC.

Cache counters from the first three native frames of each generated
program show frequent reuse even with self-modifying code.

| Program | Single-instruction hits | Block slot hits |
| --- | ---: | ---: |
| cpu-loop | 57,274 / 57,306 | 57,247 / 57,306 |
| ram-code | 38,235 / 40,044 | 38,221 / 40,044 |

Both caches hit over 99.8% on the register loop and over 95% on RAM
code. A hit still requires a timed opcode read, tag validation and an
indirect function call. High hit rates alone did not translate into a
speedup over the direct switch. These counters describe two short
native runs, separate from the release Wasm timings.

All 15 release and diagnostic pairs passed 17 generated programs
(552 frames each), the 600-frame private PAL recording and the
4,118-frame private NTSC recording. The deliberate pixel mismatch
was reduced to one nonzero frame of input. All 21 unit tests passed,
as did the player tests on every release. A separate clean build
reproduced all 30 Wasm binaries. Stock, fast and scalar-fast matched
G8 byte for byte.

## Live player

Both paired sites reproduced their measured modules. Chrome ran the
batch site with SIMD enabled and with the scalar fallback forced.
The 23-frame and 24-frame input recordings replayed on all 15 builds.
The following short ExHiROM samples had zero audio underruns after
priming.

| Module | Viewport | PAL fps | NTSC fps | Canvas updates | Coalesced frames | Total canvas ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Batch | Desktop | 50.5 | 59.9 | 68 | 0 | 3.1 |
| Batch | Phone | 50.3 | 60.2 | 64 | 4 | 1.6 |
| Scalar-batch | Desktop | 50.4 | 60.1 | 68 | 0 | 2.0 |
| Scalar-batch | Phone | 50.4 | 60.2 | 58 | 10 | 1.6 |

The phone viewport used the desktop CPU. Physical phones and tablets
remain unmeasured. Both phone runs combined some frames during
presentation despite stable audio. G10 should measure that separately
from uncapped CPU throughput.

## How to read the measurements

- Apple M1 Max and WASI Clang 21.1.8. The initial comparison used
  Chrome and four active CPU programs. The second added a WAI-heavy
  renderer and tested both rendering paths in three desktop browsers.
  Only one private game contributed to the timings. Compare variants
  within each run. G8 and G9 use different workload mixes.
- Every run starts at reset. Each module runs 600 warmup frames and
  four timed 100-frame intervals. Execution order rotates between
  blocks. A second fresh page reverses module order. That gives 800
  timed frames per program per build. Equal-program and frame-weighted
  means agree. Timed work includes audio and video generation. Between
  blocks the harness checks WRAM, normalized pixels, PCM and sample count.
- A win means a strictly faster matched block. Gains divide the relevant
  G8 mean by the candidate mean and subtract one. The p95 is the nearest
  rank of 100-frame means. For each program it is the slowest of eight
  blocks. Timing noise can exceed small differences.
- Browser compilation measures the time to resolve WebAssembly.compile
  from decoded bytes. First and median times come from a running browser
  with possible code caching and timer rounding. This excludes browser
  launch, network, base64 decoding and later optimizing compilation.
  Instantiation is measured separately. Load includes copying the
  cartridge and creating the console. Presentation is measured in the
  player separately.
- [Build metadata](g9-data/matrix.json), [timing samples](g9-data/timings.csv)
  and [summary statistics](g9-data/summary.csv) exclude private input
  paths and digests. The stages are `screen` for the first Chrome pass
  and `final` for the three-engine comparison. The summary includes
  per-program p95, throughput and wins relative to both stock and G8.
