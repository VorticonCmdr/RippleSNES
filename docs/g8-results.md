# G8 Time and audio measurements

**The combined build improved throughput by 53–69% over G7 full**
across five equally weighted workloads. It won all 120 matched blocks.
Most of the gain came from enabling the existing G1 event clock. Against
G7 with that clock already enabled, the new wait and audio changes added
**10–11%** and won 113 of 120 blocks.

Use `python3 build.py --simd full --timing fast` for the
[paired player](g8.md). The measured SIMD module is 101,066 bytes,
27,980 with Brotli. That adds 733 raw bytes or 243 compressed bytes to
G7 full. The scalar fallback is 98,258 bytes, 26,998 compressed.
The stock callback interpreter remains the default.

| Engine | Events vs G7 | WAI vs events | Fast vs WAI | Fast vs events | Fast vs G7 | Fast vs stock | Scalar-fast vs G6 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome 159.0.8154.113 | +52.9% | +5.9% | +4.2% | +10.4% | +68.7% | 3.60× | +57.4% |
| Firefox 162.0 | +38.3% | +5.5% | +4.9% | +10.7% | +53.0% | 3.50× | +42.7% |
| WebKit 27.2 | +43.2% | +6.6% | +4.5% | +11.4% | +59.6% | 3.71× | +49.0% |

These are uncapped emulator timings on one desktop. The five workloads
include four generated programs and one private NTSC replay. They give
a different mix of CPU and PPU work from the G7 benchmark. Every
comparison here reran the relevant control on the same inputs.

- On the private replay, G8 cut Chrome time from 1.245 to 0.800 ms/frame.
  Firefox went from 1.361 to 0.969 and WebKit from 1.175 to 0.818.
  That is 40–56% more throughput than G7 and 2.5–5.3% above events alone.
- Batching WAI added 41–46% over events on the interrupt-driven raster
  program. On the other four workloads its effect ranged from −1.7% to
  +0.7%. Across all programs WAI alone won only 61 of 120 blocks.
- Adding the audio changes to WAI improved the five-workload mean by
  4.2–4.9% and won 115 of 120 blocks. The combined scalar path also
  improved over G6 hybrid on all 120 blocks. The next interpreter
  benchmarks should include active CPU loops and the private replay.

## Five-workload comparison

Times are milliseconds. The first table pools all blocks. The second
reports mean time per frame by program. G6 denotes hybrid, and G7
denotes full SIMD.

| Engine | Build | Instantiate first / median ms | Load median ms | Mean ms/frame | p95 | Throughput vs stock | Wins vs stock |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome | stock | 0.9 / 0.70 | 0.60 | 2.670 | 4.225 | — | — |
| Chrome | hybrid | 0.3 / 0.40 | 0.70 | 1.432 | 1.778 | +86.5% | 40/40 |
| Chrome | scalar-fast | 0.4 / 0.55 | 0.70 | 0.910 | 1.254 | +193.4% | 40/40 |
| Chrome | full | 0.5 / 0.45 | 0.70 | 1.252 | 1.317 | +113.3% | 40/40 |
| Chrome | events | 0.7 / 0.60 | 0.65 | 0.819 | 0.887 | +226.1% | 40/40 |
| Chrome | wai | 0.4 / 0.40 | 0.70 | 0.773 | 0.883 | +245.3% | 40/40 |
| Chrome | fast | 0.5 / 0.60 | 0.65 | 0.742 | 0.859 | +259.8% | 40/40 |
| Firefox | stock | 3.0 / 2.50 | 0.00 | 3.094 | 4.680 | — | — |
| Firefox | hybrid | 1.0 / 1.00 | 0.00 | 1.552 | 1.880 | +99.4% | 40/40 |
| Firefox | scalar-fast | 2.0 / 1.00 | 1.00 | 1.087 | 1.490 | +184.6% | 40/40 |
| Firefox | full | 2.0 / 1.00 | 0.00 | 1.353 | 1.470 | +128.6% | 40/40 |
| Firefox | events | 1.0 / 1.00 | 0.50 | 0.979 | 1.090 | +216.1% | 40/40 |
| Firefox | wai | 0.0 / 1.00 | 0.00 | 0.928 | 1.100 | +233.6% | 40/40 |
| Firefox | fast | 1.0 / 2.50 | 0.00 | 0.885 | 1.040 | +249.8% | 40/40 |
| WebKit | stock | 5.0 / 1.00 | 1.00 | 2.653 | 4.270 | — | — |
| WebKit | hybrid | 1.0 / 1.00 | 1.00 | 1.333 | 1.710 | +99.1% | 40/40 |
| WebKit | scalar-fast | 1.0 / 1.00 | 1.00 | 0.894 | 1.300 | +196.7% | 40/40 |
| WebKit | full | 1.0 / 1.00 | 1.00 | 1.140 | 1.200 | +132.7% | 40/40 |
| WebKit | events | 0.0 / 1.00 | 1.00 | 0.796 | 0.870 | +233.2% | 40/40 |
| WebKit | wai | 1.0 / 1.00 | 1.00 | 0.747 | 0.870 | +255.3% | 40/40 |
| WebKit | fast | 1.0 / 1.00 | 1.00 | 0.714 | 0.840 | +271.3% | 40/40 |

| Engine | Workload | Stock | G6 | Scalar-fast | G7 | Events | WAI | Fast | Fast vs stock | Fast vs G7 | Wins vs stock |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome | lo-tiles-ntsc | 3.733 | 1.744 | 0.953 | 1.309 | 0.831 | 0.590 | 0.554 | +573.8% | +136.2% | 8/8 |
| Chrome | bus-copy | 1.881 | 1.243 | 0.795 | 1.246 | 0.818 | 0.824 | 0.794 | +137.0% | +56.9% | 8/8 |
| Chrome | echo | 1.795 | 1.179 | 0.706 | 1.161 | 0.729 | 0.742 | 0.708 | +153.7% | +64.1% | 8/8 |
| Chrome | brr | 1.919 | 1.306 | 0.852 | 1.300 | 0.874 | 0.874 | 0.854 | +124.6% | +52.1% | 8/8 |
| Chrome | private-ntsc | 4.021 | 1.686 | 1.243 | 1.245 | 0.842 | 0.836 | 0.800 | +402.8% | +55.6% | 8/8 |
| Firefox | lo-tiles-ntsc | 4.096 | 1.798 | 1.056 | 1.329 | 0.917 | 0.628 | 0.594 | +589.9% | +123.8% | 8/8 |
| Firefox | bus-copy | 2.361 | 1.395 | 1.008 | 1.387 | 1.029 | 1.031 | 0.977 | +141.6% | +41.9% | 8/8 |
| Firefox | echo | 2.190 | 1.252 | 0.864 | 1.252 | 0.879 | 0.890 | 0.855 | +156.1% | +46.5% | 8/8 |
| Firefox | brr | 2.369 | 1.454 | 1.046 | 1.438 | 1.076 | 1.085 | 1.027 | +130.5% | +39.9% | 8/8 |
| Firefox | private-ntsc | 4.454 | 1.860 | 1.463 | 1.361 | 0.992 | 1.004 | 0.969 | +359.7% | +40.5% | 8/8 |
| WebKit | lo-tiles-ntsc | 3.650 | 1.636 | 0.944 | 1.166 | 0.787 | 0.545 | 0.505 | +622.8% | +130.9% | 8/8 |
| WebKit | bus-copy | 1.873 | 1.111 | 0.736 | 1.108 | 0.773 | 0.770 | 0.735 | +154.8% | +50.7% | 8/8 |
| WebKit | echo | 1.801 | 1.073 | 0.674 | 1.068 | 0.708 | 0.711 | 0.679 | +165.4% | +57.3% | 8/8 |
| WebKit | brr | 1.889 | 1.189 | 0.840 | 1.184 | 0.864 | 0.859 | 0.836 | +125.9% | +41.6% | 8/8 |
| WebKit | private-ntsc | 4.053 | 1.655 | 1.278 | 1.175 | 0.850 | 0.849 | 0.818 | +395.7% | +43.7% | 8/8 |

## Initial Chrome comparison

This pass used the interrupt-driven raster, looping BRR instrument and
private replay. Compare individual SPC and DSP patches with full.
Each gave less than 1% on average. Combining timer edges, interpolation
and mixing gave 2.2%. The packed BRR decoder added 782 bytes to full
for about 0.5% overall. Keep it as a laboratory variant. The combined
preset retains the original decoder.

| Build | Bytes | Brotli | Vector ops | Instantiate first / median ms | Load median ms | Mean ms/frame | p95 | Throughput vs stock | Wins vs stock |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| stock | 98,351 | 22,631 | 0 | 1.1 / 0.80 | 0.60 | 3.219 | 4.229 | — | — |
| hybrid | 97,525 | 26,754 | 0 | 0.4 / 0.40 | 0.80 | 1.564 | 1.768 | +105.9% | 24/24 |
| full | 100,333 | 27,737 | 460 | 0.3 / 0.40 | 0.80 | 1.283 | 1.314 | +150.9% | 24/24 |
| graphics | 100,482 | 27,675 | 428 | 0.4 / 0.50 | 0.65 | 1.289 | 1.319 | +149.7% | 24/24 |
| events | 100,778 | 27,813 | 460 | 0.8 / 0.30 | 0.65 | 0.844 | 0.874 | +281.6% | 24/24 |
| wai | 101,064 | 28,032 | 460 | 0.4 / 0.40 | 0.65 | 0.770 | 0.896 | +318.2% | 24/24 |
| edges | 100,267 | 27,745 | 460 | 0.3 / 0.30 | 0.70 | 1.277 | 1.306 | +152.2% | 24/24 |
| brr | 101,115 | 27,897 | 460 | 0.4 / 0.35 | 0.60 | 1.277 | 1.314 | +152.1% | 24/24 |
| gauss | 100,418 | 27,771 | 460 | 0.3 / 0.40 | 0.60 | 1.272 | 1.299 | +153.2% | 24/24 |
| mix | 100,316 | 27,779 | 460 | 0.2 / 0.45 | 0.65 | 1.273 | 1.306 | +152.9% | 24/24 |
| sound | 100,335 | 27,800 | 460 | 0.4 / 0.40 | 0.70 | 1.255 | 1.283 | +156.6% | 24/24 |
| fast | 101,066 | 27,980 | 460 | 0.7 / 0.50 | 0.65 | 0.735 | 0.862 | +337.9% | 24/24 |
| scalar-fast | 98,258 | 26,998 | 0 | 0.3 / 0.70 | 0.80 | 1.014 | 1.299 | +217.3% | 24/24 |

## Echo in isolation

The echo program produces sound only through the filtered return. Both
graphics and full enable vector rendering. Only full uses the explicit
vector FIR. Its advantage was 1.3% in Chrome, 0.8% in Firefox and 0.4%
in WebKit, with 14 wins in 24 matched blocks. That is weak evidence for
a general benefit. Retain the G7 configuration for continuity. Adding
the new sound changes to full won all 24 blocks here.

| Engine | Build | Instantiate first / median ms | Load median ms | Mean ms/frame | p95 | Throughput vs stock | Wins vs stock |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome | stock | 1.0 / 0.70 | 0.60 | 1.816 | 1.828 | — | — |
| Chrome | full | 0.3 / 0.30 | 0.60 | 1.169 | 1.185 | +55.3% | 8/8 |
| Chrome | graphics | 0.3 / 0.35 | 0.75 | 1.185 | 1.200 | +53.3% | 8/8 |
| Chrome | sound | 0.5 / 0.70 | 0.65 | 1.159 | 1.176 | +56.8% | 8/8 |
| Firefox | stock | 3.0 / 2.50 | 0.00 | 2.123 | 2.150 | — | — |
| Firefox | full | 1.0 / 1.00 | 0.50 | 1.244 | 1.280 | +70.7% | 8/8 |
| Firefox | graphics | 2.0 / 1.50 | 0.50 | 1.254 | 1.290 | +69.3% | 8/8 |
| Firefox | sound | 1.0 / 2.00 | 0.00 | 1.209 | 1.260 | +75.6% | 8/8 |
| WebKit | stock | 1.0 / 1.00 | 1.00 | 1.765 | 1.770 | — | — |
| WebKit | full | 0.0 / 0.00 | 1.00 | 1.071 | 1.090 | +64.8% | 8/8 |
| WebKit | graphics | 1.0 / 1.00 | 0.50 | 1.075 | 1.090 | +64.2% | 8/8 |
| WebKit | sound | 1.0 / 1.00 | 0.50 | 1.019 | 1.020 | +73.3% | 8/8 |

## Clock precision

G8 keeps LakeSnes's repeated double addition on each two-master-clock
tick, even inside a quiet span. The rational experiment used the same
nominal constants as the core. It compared cumulative integer catch-up
requests with the floor of `frames × 32,040 × 32 / rate`. The table uses
60 or 50 nominal frames per second for 120 seconds, independently of
the player's 60.1 or 50 fps audio pacing.

| Region | First differing nominal frame | Different deadlines | Final floating phase error in SPC cycles |
| --- | ---: | ---: | ---: |
| NTSC | 1 | 7,200 / 7,200 | −0.000322565 |
| PAL | 5 | 1,200 / 6,000 | −0.000360012 |

At exact integer boundaries the accumulated double was just below the
integer. The cumulative request then trailed the rational value by one
cycle. The error stays fractional across frames. It does not add up to
7,200 missing cycles. Actual port access times, short or long lines and
SPC opcode completion can change which differences become observable.
These are arithmetic results, independent of the actual frame traces.
No intentional timing correction was enabled.

## Correctness and browser playback

The native comparison matched 5,687,076 bytes across 2,752 wake cases,
131,072 SPC bus cycles, 4,096 eight-voice DSP samples, save/restore
points and 600 real emulated frames in each region. It also checked the
order of echo writes and SPC accesses on a shared RAM address. The
arithmetic experiment above runs separately from these comparisons.

All 13 release and diagnostic pairs passed 15 generated programs
(456 frames per build). The fault test recovered a deliberately changed
pixel at frame four and reduced the input to one nonzero frame. All
26 Wasm binaries reproduced from a second build. The stock, hybrid and
full controls matched the G7 binaries byte for byte. All 20 unit tests
passed, and the player tests passed independently on every release.

Each build also matched native stock for all 600 private PAL and 4,118
private NTSC frames. The paired site reproduced the exact measured
modules. Both 24-frame input recordings from the live player replayed
successfully across all 13 builds.

Chrome selected SIMD normally and fetched the scalar module when SIMD
validation was forced off. All four short ExHiROM samples had zero
audio underruns after priming.

| Module | Viewport | PAL fps | NTSC fps | Canvas updates | Coalesced frames | Total canvas ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Fast | Desktop | 50.5 | 60.1 | 68 | 0 | 1.5 |
| Fast | Phone | 50.3 | 59.4 | 65 | 3 | 1.4 |
| Scalar-fast | Desktop | 50.3 | 59.6 | 67 | 1 | 1.9 |
| Scalar-fast | Phone | 50.4 | 60.1 | 68 | 0 | 2.2 |

The phone viewport ran on the desktop CPU. Physical phones and tablets
remain unmeasured. Some display callbacks combined frames while audio
continued to pace emulation at the regional rate.

## Reading the data

- Apple M1 Max, WASI Clang 21.1.8. Each browser started a fresh page
  twice per workload. The second pass reversed module order. First and
  median instantiation times start with decoded bytes in a running
  browser. Timer rounding and compilation caches affect short measurements.
  Load time includes cartridge copy and console initialization. Network
  transfer, browser startup and first paint are excluded.
- Each pass started at reset. After 600 warmup frames, builds rotated
  through four matched 100-frame intervals. WRAM, normalized pixels,
  PCM and sample count were checked outside each timed interval. Timings
  include audio and RGBA production. The player test measures presentation
  separately.
- Equal-program and frame-weighted means agree because each program
  contributes 800 timed frames per build. Throughput gain divides the
  control mean by the candidate mean and subtracts one. Wins count
  strictly faster matched blocks. The p95 is the nearest rank among
  100-frame means. For one workload this is the slowest of eight blocks.
  Compare builds within a run. Small differences may reflect timing noise.
- Peak observed linear memory after loading was 12,845,056 bytes for stock
  and 12,910,592 bytes for the compact variants. Browser and JIT allocations
  are excluded. Brotli uses Node defaults. Vector counts come from
  llvm-objdump and describe the binary, independent of how often code runs.
- The [module configurations](g8-data/matrix.json),
  [block timings](g8-data/timings.csv) and [summary statistics](g8-data/summary.csv)
  omit private paths and input digests. The stages are `screen` for the
  initial Chrome runs, `final` for five workloads across three browsers
  and `fir` for the separate echo comparison. Per-workload p95 and
  matched wins over stock appear in the summary.
