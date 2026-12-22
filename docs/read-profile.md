# G18 CPU memory reads

**The best trial improved Chrome replay throughput by 3.12%.** A
shortcut for ordinary mapped reads reduced time per frame from 0.7200
to 0.6982 ms. It saved 21.8 µs per frame and won 219 of 234 matched
blocks. The largest cost inside a read is advancing the hardware clock.
The shortcut still performs that work, with fewer decisions on the
common path. All changes remain experimental.

[Explore by workload and browser](read-profile.html) ·
[Overall G18 results](overall-g18.md) · [Trial code](../lab/read_trials.h)

## What a CPU read costs

A fresh Chrome 159 profile on Apple M1 Max put **22.93%** of recording
time directly in `snes_cpuRead`, close to the previous 23.3%. Another
**2.95%** was in `snes_runCycles` with that read as its immediate caller.
These two disjoint groups account for 25.88% of the run. This excludes
other callees, including actual DMA transfers and device handlers.
It also excludes clock work initiated by other operations.

The release inlines access timing, the DMA request check, short clock
advances and mapped reads into one Wasm function. A separate diagnostic
kept those four helpers out of line so Chrome could sample each one.

| Diagnostic helper | Share of four replay helpers | Whole replay | Whole mixed suite |
| --- | ---: | ---: | ---: |
| Advance the clock and check for events | 55.5% | 13.09% | 8.69% |
| Determine the access length | 24.9% | 5.88% | 3.65% |
| Fetch the byte and update open bus | 18.6% | 4.38% | 2.50% |
| Check for pending DMA | 1.0% | 0.24% | 0.08% |

The first column normalizes the four replay helpers to 100%. The last
two use all samples in their respective diagnostic runs. The wrapper
itself took another 0.70% on the recordings and the directly attributed
clock fallback took 2.83%. DMA handling and decoded I/O run in other
functions. The small DMA figure covers only the request check.

Splitting the helpers increased replay time per frame by 8.3%.
The extra calls and changed code layout limit how accurately these
ratios describe the release. The two requested sampling intervals
gave similar rankings, with the short clock helper at 13.06% and 13.12%.
All optimization gains below use separate runs with the profiler off.

- **Clock work dominates.** A quiet read checks whether the span fits
  before the next event and whether it crosses DRAM refresh. It updates
  position, elapsed cycles, the automatic controller timer and the sound
  processor's time. The [clock](../core/quiet_clock.h) preserves three
  or four floating-point additions in order. Replacing them with one
  multiply can change APU synchronization.
- **The compiler repeats the page calculation.** In the G18 Wasm,
  `snes_cpuRead` indexes the same [8 KiB page table](../core/bus_map.h)
  first to select the access length, then again after DMA and timing
  to load the byte. The DMA guard loads three adjacent status bytes.
- **Opcode fetches are only part of the cost.** Among release samples
  inside `snes_cpuRead`, the immediate callers included `cpu_runGroup`
  (33.3%), `cpu_lda` (19.6%) and `cpu_adrDp` (11.4%). Chrome could not
  resolve a Wasm caller for 12.4%. These percentages describe sampled
  time, while the counts below describe calls.

[Release replay samples](read-data/release/full-simd-rewind.json) ·
[Diagnostic replay samples](read-data/split/full-simd-rewind.json) ·
[Release mixed samples](read-data/release/mixed-simd-rewind.json) ·
[Diagnostic mixed samples](read-data/split/mixed-simd-rewind.json)

## What happens on a typical access

The [counter build](../lab/read_counts.h) observed **377,511,310 CPU
reads** in one pass over the recordings, or 32,266 per frame. It
counts one call per CPU byte read. Transfers performed by DMA are
excluded. The four recordings cover one NTSC game, Lemmings.

| Condition | [Recordings](read-data/full-counts.json) | [Mixed](read-data/mixed-counts.json) |
| --- | ---: | ---: |
| Opcode fetch | 36.66% | 39.24% |
| All bytes through `cpu_readOpcode`, including operands | 71.65% | 77.84% |
| Direct ROM | 74.92% | 87.17% |
| Direct RAM | 24.24% | 9.57% |
| Decoder fallback | 0.84% | 3.26% |
| Eight master cycles | 99.16% | 82.87% |
| Six master cycles | 0.84% | 17.13% |
| Pending DMA or HDMA | 0.58% | 0.49% |
| Crossed DRAM refresh | 0.60% | 0.58% |
| Beyond cached event boundary | 3.05% | 2.77% |
| Eligible for a short clock advance | 96.35% | 96.65% |
| Mapped, no pending DMA, eligible for a short advance | 94.96% | 93.01% |
| Same conditions and eight cycles | 94.96% | 79.57% |

Rows overlap. DMA is tested before it is serviced. The clock conditions
use the resulting horizontal position. Landing exactly on an event leaves
its tick to the next access, while landing on H=536 incurs refresh.
Neither suite used 12-cycle CPU reads after warmup. The native tests
exercise them separately.

The mixed suite averaged 18,306 reads per frame, ranging from just
61 on NTSC tiles to 41,611 on memory copy. That copy loop spent 41.48%
of release samples inside `snes_cpuRead` and 48.81% of its reads took
six cycles. A path optimized only for eight cycles would miss almost
half of its traffic. On raster effects, CPU reads took only 0.10% of
release samples.

## Whole-frame experiments

The first comparison ran G18 SIMD with rewind against four trials
and the split diagnostic. Times are milliseconds per frame. Gain is
G18 mean divided by trial mean, minus one. The p95 is over 100-frame
block means. Each pass started from reset.

| [Chrome recordings](read-data/chrome-full.json) | Mean | p95 | Gain | Faster blocks | Pass 1 | Pass 2 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| G18 | 0.72471 | 0.846 | — | — | — | — |
| Separate helper diagnostic | 0.78490 | 0.909 | −7.67% | 0/234 | −7.58% | −7.75% |
| Reuse the page pointer | 0.71751 | 0.844 | +1.00% | 175/234 | +1.19% | +0.82% |
| Load the DMA flags together | 0.71983 | 0.843 | +0.68% | 151/234 | +0.64% | +0.72% |
| Simplify clock checks | 0.72494 | 0.843 | −0.03% | 112/234 | −0.16% | +0.09% |
| All three changes | 0.71224 | 0.831 | +1.75% | 191/234 | +1.95% | +1.55% |

The page trial keeps the page pointer across timing and reads the
byte afterwards, since DMA can rewrite the address during a fetch.
The DMA trial checks three adjacent request bytes in one little-endian
load and masks off the unrelated channel mask. It verifies the offsets
at compile time. The clock trial uses unsigned subtraction to test
refresh and explicitly handles the six, eight and twelve cycle cases.
All variants preserve clock ordering and open bus updates.

The three changes together saved 12.5 µs per frame. The gain ranged
from 1.27% on Level 1 to 2.03% during boot and title. The clock trial
alone was flat across the replays and slowed the Chrome copy loop by
2.90%. That motivated a second comparison leaving the clock code intact.

## Follow-up comparison

A second run repeated the same three-change Wasm alongside two
alternatives. The first pairs page reuse with the packed DMA check
and keeps G18’s original clock checks. The second takes a direct
path for a mapped six- or eight-cycle read when DMA is clear, the
span fits before the next event and refresh is clear. All other
accesses take the original G18 path, including I/O and transfers
that can change the byte being fetched.

| [Chrome recordings](read-data/chrome-full-mapped.json) | Mean ms | p95 | Gain | Faster blocks | Pass 1 | Pass 2 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| G18 | 0.72002 | 0.845 | — | — | — | — |
| All three changes | 0.70487 | 0.832 | +2.15% | 212/234 | +2.23% | +2.07% |
| Page reuse + DMA check | 0.70613 | 0.828 | +1.97% | 197/234 | +1.98% | +1.95% |
| Mapped shortcut | 0.69823 | 0.816 | +3.12% | 219/234 | +3.08% | +3.17% |

| Recording | All three | Page + DMA | Mapped shortcut |
| --- | ---: | ---: | ---: |
| Level 1 win | +2.24% | +1.79% | +2.57% |
| Two players | +1.81% | +1.58% | +2.28% |
| Password | +1.97% | +1.80% | +2.89% |
| Boot and title | +2.21% | +2.20% | +3.71% |

The mapped shortcut led on every recording. Boot and title accounted
for 48% of frames and saw the largest improvement. The two passes
gained 3.08% and 3.17%. The trial adds 361 bytes to the 139,387-byte
Wasm, or 82 bytes compressed with Brotli. It changes no state fields.

The identical three-change module gained 1.75% in the first comparison
and 2.15% in the second. Its lead over page reuse plus the DMA check
in the second comparison was only 0.18 percentage points. The clock
rewrite alone has little supporting evidence.

## Browser results on mixed workloads

Each percentage compares a trial with the G18 instance in the same
run. The links in each row open the two independent timing files.

| Engine | Page reuse | DMA check | Clock checks | All three | All three, repeat | Page + DMA | Mapped shortcut |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome 159 [first](read-data/chrome-mixed.json) / [repeat](read-data/chrome-mixed-mapped.json) | +0.53% | +0.52% | −0.89% | +0.67% | −0.02% | +0.77% | +1.50% |
| Firefox 162 [first](read-data/firefox-mixed.json) / [repeat](read-data/firefox-mixed-mapped.json) | +0.11% | +0.68% | +0.37% | +0.97% | +1.26% | +1.00% | +3.63% |
| WebKit 27.2 [first](read-data/webkit-mixed.json) / [repeat](read-data/webkit-mixed-mapped.json) | −0.30% | −0.11% | −0.43% | +0.44% | +0.85% | +1.35% | +2.94% |

| Mapped shortcut | G18 ms | Trial ms | Faster blocks | Pass 1 | Pass 2 | CPU loop | Memory copy | Raster effects |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome | 0.61878 | 0.60966 | 45/64 | +1.31% | +1.69% | +3.98% | +3.86% | +0.11% |
| Firefox | 0.71328 | 0.68828 | 45/64 | +4.69% | +2.58% | +6.43% | +6.84% | +2.58% |
| WebKit | 0.57437 | 0.55797 | 47/64 | +2.91% | +2.97% | +4.94% | +6.87% | +0.89% |

## What is realistically available

The strongest candidate for a production comparison is the **mapped
shortcut**. It preserves every read and still checks each access for
pending DMA, refresh and events. Its advantage comes from keeping the
common path short. The measurements do not divide that saving exactly
among the individual checks.

For these recordings, a practical target is around **3% more throughput**
over G18 SIMD with rewind. As a scale check, reducing the entire
22.93% read function by 10% at fixed cost elsewhere would improve
throughput by 2.35%. Most of that time pays for work the emulator must
still perform, including precise audio timing. A large gain from
optimizing only the byte load looks unlikely.

The CPU-heavy cases provide the clearest evidence beyond the recordings.
The mapped path improved both the register loop and memory copy in all
three desktop engines. Expect much less on software that spends most
of the frame waiting for interrupts. In particular, Chrome's three
graphics tests moved by less than half a percent each. Firefox gained
4.91% on continuous DMA despite that test issuing just 159 CPU reads
per frame. Code layout and run variation can also move timings. Avoid
attributing each change to reads alone.

Before shipping, compare the mapped path directly with G18 in more
alternating runs and include the scalar fallback. Retain the timing
traces, self-modifying code, FastROM, page-edge, DMA and state-restore
tests. The results here are for the SIMD path on one machine.

## Verification and method

- [Build scripts](../lab/reads.py) modify temporary copies of the
  patched sources. The control matched the G18 SIMD Wasm byte for
  byte. Named modules include the matching stripped module as a
  prefix. Production files and saves are unchanged.
- The [native check](../checks/reads.py) compared each diagnostic or
  trial read implementation against the G18 read path on 440,638
  timestamped CPU bus operations. Each trace matched all 37,874,612
  bytes, including data, open bus, clock position, interrupts, DMA
  flags and exact floating-point APU state. Tests cover wrapping
  instruction fetches, DMA rewriting code, refresh and IRQ boundaries,
  both regions, all four mappers and both FastROM settings.
- The [Wasm checks](../checks/render.js) compared the release, named
  builds, counters, diagnostic and trials on 21 generated inputs,
  including state exchange, rewind and prediction. Browser comparisons
  checked WRAM, normalized pixels, sample count and the last frame's
  stereo PCM every 100 frames including warmup, plus final serialized
  state. Every comparison passed. Checkpoints can miss transient errors.
- [Chrome sampling](../lab/profile.js) used 173 and 263 µs requested
  intervals on separate passes. Each capture's sample proportions
  are weighted by elapsed time. The release and diagnostic yielded
  65,501 and 71,025 samples on the recordings, 15,266 and 16,010 on
  mixed workloads. The [counter pass](../lab/read_counts.js) excludes
  the first 600 frames, just like sampling and timing.
- The [benchmark](../lab/bench.js) rotates player order every 100 frames,
  reverses initial order on the second pass and runs browsers sequentially.
  Each comparison timed 23,400 frames per variant on the recordings and
  6,400 frames per variant per engine on the mixed suite. The mixed
  suite uses seven generated programs and a Level 1 excerpt. Local
  cartridge and controller hashes and frame ranges matched the previous
  G18 comparison. Both suites include rewind snapshots and battery
  checks during forward play. Display, audio delivery, startup and
  verification are outside the timer. No physical mobile devices were
  tested.

## Reproduce

Use the [build prerequisites](../README.md#build-and-play), Node,
Playwright and installed browser engines. The following Bash commands
run the seven generated workloads without private inputs. Reports go
under `build/reads/`. The comparison scripts call the G18 control
`stock`.

```bash
npm run reads:build
npm run reads:check
profile_reads() {
  local suite=$1 manifest=$2
  shift 2
  local engines=chrome
  if [[ $suite == mixed ]]; then engines=chrome,firefox,webkit; fi
  local timing="build/reads/chrome-$suite.json"
  npm run reads:bench -- --engines "$engines" "$@" &&
  npm run reads:bench -- --mapped --engines "$engines" "$@" &&
  npm run reads:sample -- release --match "$timing" "$@" &&
  npm run reads:sample -- split --match "$timing" "$@" &&
  node lab/read_counts.js "$timing" ${manifest:+"$manifest"} > "build/reads/$suite-counts.json"
}
profile_reads mixed ""
npm run reads:report
```

With the same [local recordings](g1.md#private-inputs), use the
following calls instead of the generated-only invocation.

```bash
profile_reads full build/private/overall.json --manifest build/private/overall.json \
  --cases level1-win,two-player,password,boot-title --blocks all
profile_reads mixed build/private/manifest.json --manifest build/private/manifest.json \
  --cases private-ntsc,cpu-loop,bus-copy,dma-stream,lo-tiles-ntsc,hi-modes-pal,raster-mix,brr
npm run reads:report
```

The archived measurements can also be inspected directly with
`python3 lab/read_report.py docs/read-data`. The [data directory](read-data/)
contains block means, call counts and summarized profiles. Raw Chrome
stacks, input fingerprints and cartridges stay local.
