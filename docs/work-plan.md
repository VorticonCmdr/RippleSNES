# RippleSNES work plan

RippleSNES takes its name from ripples on a lake. LakeSnes supplies the
65C816 interpreter, SPC700, DSP, PPU, DMA and cartridge logic. One browser
module runs every supported cartridge. A ROM is local input, never a build
dependency. The compiler experiment that motivated this project remains
separate. No address lists, per-title patches, ROM checksums for admission,
translated game code or assets belong in the core.

The [GitHub Pages workflow](../.github/workflows/pages.yml) builds and
tests [G124](g124.md) for the [public player](https://www.decompile.tools/RippleSNES/).
This release includes the expansion boards and input changes from G26
through G124. Board support remains experimental. Only the contents
of `build/site` are deployed.

[G0 player](g0.md), [G1 verification](g1.md), [G2 compiler experiments](g2.md),
[G3 bus and DMA](g3.md), [G4 frame output](g4.md),
[G5 tiles and composition](g5.md), [G6 scanlines](g6.md),
[G7 SIMD](g7.md), [G8 time and audio](g8.md),
[G9 interpreter](g9.md), [G10 browser scheduling](g10.md),
[G11 saves and playback](g11.md), the first
[G12 compatibility pass](g12.md), [G13 CPU access shortcuts](g13-results.md),
[G14 bulk snapshots](g14-results.md), [G15 forced blank](g15-results.md),
[G16 empty sprite groups](g16-results.md),
[G17 decoded palette](g17-results.md),
[G18 scanline setup and priority reuse](g18-results.md),
[G19 mapped CPU reads](g19-results.md),
[G20 direct mouse pointing](g20.md),
[G21 touch pointing and mouse buttons](g21.md),
[G22 native SNES mouse support](g22.md),
[G23 cursor discovery](g23.md),
[G24 catalog expansion](g24.md) and
[G25 community profiles](g25.md) are complete.
The [input roadmap](#player-input-roadmap) is complete through G25.
[G26](g26.md) adds the cartridge device interface. [G27](g27.md) tests
the original Super FX board. [G28](g28.md) runs its non-pixel instructions
in an isolated development player. [G29](g29.md) adds timed instruction
fetches, buffering, stalls and interrupts. [G30](g30.md) implements
PLOT and RPIX. Both Wasm builds agree across 600 Star Fox frames.
[G31](g31.md) repeats a 6,400-frame Star Fox flight and compares it
with Snes9x. [G32](g32.md) verifies persistence across builds and enables
the original MARIO board in the local player. The launch timing difference
remains open. [G33](g33.md) adds later Super FX boards and verifies
the opening of Doom USA revision 0. [G34](g34.md) batches Super FX events between host accesses
and measures desktop browsers and an Android WebView emulator. Physical
phone performance and the ordinary-cartridge overhead remain open.
[G35](g35.md) starts the [DSP-1 roadmap](#dsp-1-roadmap) with an
isolated board probe. Super Mario Kart reached its first projection
request on frame 87. [G36](g36.md) accepts all 14 parameter bytes
and verifies timed transfers for multiplication and radius. Hardware
timing remains unverified. [G37](g37.md) adds DSP-1B fixed-point
arithmetic and matches Snes9x on 374,528 vectors. [G38](g38.md)
verifies all three attitude matrices and 3D rotations across 103,226
commands. [G39](g39.md) returns projection results and streams Mode 7
coefficients. [G40](g40.md) closes the final raster stream and verifies
race entry and steering in Super Mario Kart with one or two players.
DSP waits explain most of the opening offset. Timed split-screen play
diverges from Snes9x after acceleration. [G41](g41.md) enables the
three DSP-1 maps experimentally in the local player. It verifies
battery saves, rewind, prediction and restoration during active DSP
work. [G42](g42.md) maps fixed DSP-1 ROM pages for CPU reads and DMA.
It compares both races on three desktop engines and an Android WebView
emulator, with G34 and G25 controls for other cartridges.
[G43](g43.md) starts the [SA-1 roadmap](#sa-1-roadmap) with an isolated
host memory probe. Kirby Super Star releases the second CPU on frame
one. Two initial ROM mappings differ from Snes9x. [G44](g44.md)
executes the second CPU in isolation. Generated programs run from
ROM and both kinds of RAM in NTSC and PAL. [G45](g45.md) runs both
CPUs on the master clock. Shared-bus arbitration is provisional.
[G46](g46.md) adds interrupts, messages and timer comparisons. Six
generated interrupt programs agree with Snes9x on the result bytes.
[G47](g47.md) adds timed arithmetic and variable-length ROM reads.
Negative division, zero divisors and the overflow flag differ from
Snes9x in the documented cases. [G48](g48.md) runs all four normal DMA
routes. [G49](g49.md) adds both character conversion paths. Generated
VRAM reports agree with Snes9x at all three color depths.
[G50](g50.md) reaches Green Greens in Kirby Super Star. Walking and
jumping first affect the picture one frame later than in Snes9x.
[G51](g51.md) enables experimental SA-1 in the local player with
cross-build saves, battery storage, rewind and prediction.
[G52](g52.md) improves Kirby gameplay throughput by 7–14% across
three desktop engines. Conversion results vary by engine.
[G53](g53.md) starts the [CX4 roadmap](#cx4-roadmap) with an isolated
host memory probe. Mega Man X2 requests its first program on frame 62.
[G54](g54.md) executes isolated instructions and matches 63,488
single-word tests against ares. [G55](g55.md) adds the data ROM and
both cache slots. Both X2 startup reports match Snes9x in isolation.
[G56](g56.md) completes both startup tests on the shared clock.
[G57](g57.md) adds DMA, suspension and IRQ. Generated transfers
match all 320 sampled bytes against Snes9x.
[G58](g58.md) reaches the factory entrance in Mega Man X2. Walking
and jumping affect the picture one frame later than in Snes9x.
[G59](g59.md) enables both CX4 layouts experimentally in the local
player with cross-build saves, prediction and rewind.
[G60](g60.md) maps idle CX4 ROM pages and batches waits and cached
instructions. X2 throughput rose 58–88% over G59 across three desktop
engines.
[G61](g61.md) starts the [S-DD1 roadmap](#s-dd1-roadmap) with an
isolated mapper probe. Street Fighter Alpha 2 requests 2,048 bytes
for VRAM on frame 9.
[G62](g62.md) matches ares on 64 generated streams and the first
local transfer in both builds.
[G63](g63.md) tracks all eight DMA channels and selects fixed-source
reads using both S-DD1 masks.
[G64](g64.md) feeds decoded bytes through normal DMA. Tick and event
clocks agree through refresh, IRQ and HDMA.
[G65](g65.md) reaches a Versus fight in Street Fighter Alpha 2.
All 608 transfers matched ares. Stage selection differs from Snes9x
with identical inputs.
[G66](g66.md) enables both S-DD1 layouts experimentally with validated
saves. The 6 MiB board has generated coverage only.
[G67](g67.md) maps S-DD1 ROM pages directly. Fight throughput rose
37–49% over G66 on desktop and 82% in an Android emulator.
[G68](g68.md) starts the [SPC7110 roadmap](#spc7110-roadmap) with
three generated cartridge sizes, two board types and gated SRAM.
[G69](g69.md) matches 20,608 register reads per build against ares.
[G70](g70.md) adds scheduled multiply and divide with native deadline tests.
[G71](g71.md) matches 104,619 ares output bytes at three depths.
[G72](g72.md) connects CPU and DMA to one stream and checks event order.
[G73](g73.md) adds an explicit, replayable calendar for the 5 MiB layout.
[G74](g74.md) matches 390 generated NTSC frames per build against Snes9x.
[G75](g75.md) enables the generated layouts in the local player with validated
saves and a battery-backed calendar. The [retail replay](g74.md#super-power-league-4)
also checks the two diagnostic restarts and the first pitches.
[G76](g76.md) maps SPC7110 ROM pages directly. Super Power League 4
batting throughput rose 51% on Chrome, 42% on WebKit and 40% on the
Android emulator. Firefox gained 10% and 32% across two runs.
The [S-RTC roadmap](#s-rtc-roadmap) adds the standalone Sharp clock.
Daikaijuu Monogatari II passes setup and reaches the waterfall cave.
[G82](g82.md) maps fixed ROM pages. Cave throughput improved by
50% in Chrome, 57% in Firefox, 41% in WebKit and 73% on an Android
emulator compared with G81.
The [DSP-2 roadmap](#dsp-2-roadmap) adds cartridge mapping, command
transfers, bitmap operations and arithmetic in G83–G86. The [G87
replay](g87.md) reaches the Hall of Champions and resurrects Iaido
in Dungeon Master USA. [G88](g88.md) enables the board and validates
partial transfers across saves. [G89](g89.md) maps fixed ROM pages and
compares both players.

[G90–G98](#obc-1-and-super-scope-roadmap) pair the OBC-1
cartridge in Metal Combat with reusable Super Scope input on port 2.
Generated tests cover both devices. Retail calibration and gameplay
remain pending.

[G99–G105](#st010-roadmap) add the ST010 board and all eight known
commands. The [generated race](g103.md) matches Snes9x on pictures
and standings in both regions. [G104](g104.md) adds persistence and
[G105](g105.md) measures fixed ROM mapping. The [USA retail replay](roc.md)
reaches the Moon City final. Hardware timing remains pending.

[G106–G114](#dsp-4-roadmap) add DSP-4. The [Top Gear 3000 USA
replays](g112.md) reach lap two with one and two players. The
[G113 player](g113.md) can resume a projection after a partial
read. [G114](g114.md) raised Chrome throughput by 44% in single-player
and 39% in split screen over G113. The [SD Gundam GX
check](g106.md) confirms the separate DSP-3 diagnostic.

[G115–G124](#dsp-3-roadmap) add experimental DSP-3 support. The
[Japanese SD Gundam GX replay](g122.md) reaches movement, the opponent
turn and combat, then returns to the map. [G123](g123.md) resumes
partial streams and reopens an in-game save. [G124](g124.md) measures
direct ROM access. On the opponent turn, Chrome increased throughput
by 46.6% over G123. Movement, combat and timing need hardware checks.

[G125–G134](#st011-roadmap) implement ST011 in isolated Wasm probes.
The µPD96050 passed [93,159 reference comparisons](g129.md).
[Generated tests](g134.md) cover both regions, persistence and
performance. The public player stays at G124. Enabling ST011 requires
verified firmware and a replay with legal computer replies.

[G135–G144](#st018-roadmap) implement ST018 in isolated Wasm builds.
Generated SNES and ARM programs matched the reference across
[6,117 mailbox operations](g141.md). The [optimized probe](g144.md)
preserved the traces and save states. The public player stays at
G124 pending hardware checks and verified play with Hayazashi Nidan
Morita Shougi 2 and its firmware.

[G145–G154](#bs-x-and-satellaview-mcc-roadmap) implement the BS-X
memory controller, flash pack and offline receiver in isolated probes.
[Generated code](g151.md) switches from the base ROM to the pack.
[Browser checks](g153.md) reopen both saves. [G154](g154.md) improves
Chrome throughput by 2.19× across five generated workloads. Retail
town boot, offline play and persistence remain open. G124 stays public.

The [G1 measurements](g1-results.md) cover rendering and timing.
[G2](g2-results.md) favored direct CPU and SPC700 bindings.
[G3](g3-results.md) combined them with page mapping and event-bounded DMA.
[G4](g4-results.md) measured direct RGBA and compact output on both the
original and optimized builds. [G5](g5-results.md) favored window spans,
active layer lists, sprite lists and brightness lookup.
[G6](g6-results.md) extended scanlines to all modes.
[G7](g7-results.md) found the largest SIMD gains in tile processing and
color math. [G8](g8-results.md) combined the G1 clock with bounded WAI
advancement, scheduled SPC timers and DSP optimizations.
[G9](g9-results.md) favored short instruction groups with the existing
CPU switch. [G10](g10-results.md) compared the same batch pair on the
page and in a worker. Use direct audio counter polling on isolated hosts
for resilience to page stalls. Keep the lower-latency main-thread path
and the message fallback available. [G11](g11-results.md) verified
battery persistence, state restore, replay and playback controls on
both threads. Keep one-frame prediction optional. [G12](g12-results.md) corrected
emulation-mode CPU behavior, I/O latches, DMA and LoROM SRAM, and added
a tested 8 MiB ExLoROM layout. Keep these changes opt-in. Mid-scanline
effects, CPU/APU synchronization and expansion chips remain open.
Preserve the reference clock arithmetic pending independent timing traces.
Keep the original callback interpreter as the default reference.

The [G12 benchmark](overall-results.md) reruns the original archived
LakeSnes Wasm alongside G12, then compares the G0 and G12 builds on a
broader suite. The two comparisons use different workloads and report
their results separately.

The [G12 profile](profile-results.md) identified short clock advances
and mapped reads as the highest priority. [G13](g13-results.md) ships
both in the optimized pair after CPU bus and clock trace comparisons.
[G14](g14-results.md) writes snapshots directly into the player buffer
and preserves version 3 states. [G15](g15-results.md) fills forced-blank
scanlines directly while keeping field, sprite and Mode 7 state. The
default reference build stays unchanged. The [G15 rendering profile](render-results.md)
found that backgrounds and final color output account for most video
time. Skipping transparent sprite groups gave the largest measured gain
among three isolated experiments. [G16](g16-results.md) skips empty
groups and merges adjacent occupied groups to limit the cost for
dense scenes. [G17](g17-results.md) caches decoded CGRAM colors
and rebuilds the table on load. [G18](g18-results.md) reuses SIMD
priority ranks until their order changes. It computes the subscreen
decision every active line and builds ordered layer lists only for
the pixel fallback. The shipped scalar module stays at G17 after
repeatable slowdowns in the PAL modes and dense sprite tests.

The [G18 benchmark and profile](overall-g18.md) repeat the original
comparison and the broader G0 suite. Chrome sampled the current
player and a separate build that exposes individual rendering stages.
The [interactive charts](overall-g18.html) show time by workload.
The [CPU read profile](read-profile.md) measures where time goes
inside a timed read and tests page reuse, DMA checks, clock changes
and a shortcut for mapped accesses. [G19](g19-results.md) ships that
shortcut in both Wasm modules after paired timing, state and browser
checks. The remaining experiments stay in the lab.

## Starting evidence and goals

In the precursor experiment on Apple M1 Max, Chrome 159 measured the following
uncapped emulation times in ms/frame. These are historical measurements from
two experiments on one title. They guide the order of work and say little
about compatibility, mobile performance or other rendering modes.

| Replay | Original interpreter | Mode 1 path | Mode 1 + events | AOT + both |
| --- | ---: | ---: | ---: | ---: |
| Level 1 | 5.035 | 2.638 | 2.099 | 2.018 |
| Two players | 4.755 | 2.645 | 2.147 | 2.113 |
| Boot and title | 4.568 | 3.836 | 3.389 | 3.222 |

With both changes the interpreter was 102,774 bytes. The translated player
was 4,619,180 bytes and delivered 4.49% more throughput across four replays.
The old corpus exercised mostly Mode 1 and no active HDMA. G1 must address
that bias. A 3–4× speedup over the original on that gameplay workload is
a research target. Normal playback stays at regional speed. Spend headroom
on slower devices, input latency, audio stability and accuracy.

## Milestones

Each row is a separately testable change. Keep a reproducible reference
build throughout. Promote a change to the default only after measuring it
and documenting its compatibility envelope.

| Step | Work | Evidence to advance |
| --- | --- | --- |
| G0 · Standalone player | Vendor the pinned MIT core. Build a single import-free Wasm interpreter. Load local raw and copier-header SFC/SMC files, detect region and mapping, drive video and stereo sound, support two controllers, pause, reset, change and fullscreen. Port Mode 1 and event timing behind independent build flags. | Clean build without any cartridge or previous repository. Exercise LoROM, HiROM, ExHiROM, PAL, NTSC, rejection and hot switching. Show actual browser play, audio and input. |
| G1 · Correctness and profiling | Create a redistributable synthetic/homebrew test set and optional private replay manifest. Add a native reference, deterministic input recording, state comparison, automatically minimized failure traces and a browser benchmark. | Cover mapper and region combinations, CPU widths, WAI, active DMA/HDMA, graphics modes, IRQ/NMI, sound and SRAM. Publish coverage gaps and per-engine baseline profiles before further optimizations. |
| G2 · LLVM and callbacks | Compare O3, size builds, full/ThinLTO, direct CPU and SPC callbacks, data layout and optional wasm-opt. Keep callback test builds. Evaluate PGO on separate training and holdout sets. | Report per-change startup, bytes, indirect calls and frame time with matching traces. |
| G3 · Bus and DMA | Generate a page map at cartridge load. Accelerate ordinary ROM, WRAM, mirrors and SRAM. Test the no-pending-DMA path, active-channel masks and event-bounded transfers. | Compare every mapping boundary, open bus, FastROM changes, MMIO side effects, address wrapping, HDMA and cycle order with the reference. |
| G4 · Frame output | Write RGBA once. Try a compact low-resolution buffer with nearest-neighbor scaling. Retain all pixels for hires, interlace, overscan and mixed frames. | Compare normalized frames including borders and resolution transitions. Measure bytes moved and actual canvas cost. |
| G5 · Tiles and composition | Cache decoded 2/4/8-bit tiles, transparent rows and flips. Invalidate on every relevant VRAM update. Try brightness tables, window spans, subscreen elimination and sprite lists. | Randomize writes between scanlines and compare pixels, priority and sprite overflow flags. Report cache hit rates and memory. |
| G6 · Remaining PPU modes | Extend the guarded scanline renderer to Mode 0, modes 2–4, hires 5/6 and affine Mode 7 in separate steps. Include mosaic, large tiles and unusual Mode 1 combinations. | Match the stock path per line, including raster changes. Fall back immediately for unsupported combinations. |
| G7 · SIMD | Benchmark automatic vectorization and explicit Wasm SIMD for decode, masks, blending, conversion and sound. | Compare scalar and SIMD builds on desktop and mobile. Keep scalar fallback and exact integer rounding. |
| G8 · Time and audio | Schedule SPC timer edges and DSP work. Evaluate WAI advancement, rational clock accumulation, BRR, interpolation, echo and mixing. | Check wake-up order, port reads, timer clears, audio sample sequences and long-run drift. Record any intentional timing correction separately. |
| G9 · Interpreter | Benchmark M/X/E variants, opcode dispatch options, predecoded instructions and block interpretation. | Exercise RAM code, self-modification, mode changes, interrupts and bank wraps. Include compilation cost and memory. |
| G10 · Browser scheduling | Move emulation into a worker, test OffscreenCanvas, a shared audio ring where available, adaptive buffering and later input sampling. | Measure input-to-display latency, frame drops, worklet underruns and background/resume behavior. Retain a path without shared memory. |
| G11 · Player features | Add battery persistence and export first, versioned states, deterministic replay, rewind, frame advance, run-ahead, slow motion and turbo. | Round-trip states and saves across reloads. Preserve real hardware state through skipped presentation. Isolate speculative audio, input and saves. |
| G12 · Compatibility | Investigate known core differences, CPU emulation mode, raster effects, DSP timing, DMA, controllers and PAL. Review the dinkc64 fork for ExLoROM and CX4. Evaluate DSP cartridges, Super FX, SA-1 and other chips individually. | Each fix has a minimal reproducer and independent evidence. Each newly supported mapper, device or chip gets explicit detection and tests. |

## Player input roadmap

G19 closes the performance phase. Keep the emulator general purpose and
put optional direct pointing in the player. A bundled, declarative catalog
can identify a supported revision by its headerless payload digest. It must
never decide whether a cartridge can run. Keep game addresses out of the
interpreter, ship no ROMs and leave standard controllers available everywhere.
A direct point moves the in-game cursor at the next eligible handler call
without simulating a sequence of direction presses.

| Step | Work | Evidence to advance |
| --- | --- | --- |
| G20 · Direct pointing | Add a generic engine, versioned JSON schema and catalog. Start with Lemmings USA 1.1 single player. Offer opt-in mouse movement and primary click. | Match the earlier single-frame cursor and click tests. Check bounds, wrong revisions, menus, multiplayer, playback, save states and both player schedules. Keep disabled execution free of per-instruction checks. |
| [G21 · Touch and controls](g21.md) | Add tap, drag to aim, cancellation and configurable mouse buttons. | Verify phone and tablet layouts, fullscreen, multitouch and coexistence with the virtual pad. |
| [G22 · Native SNES mouse](g22.md) | Offer the hardware peripheral independently on either port. | Test serial reports, buttons, sensitivity, motion accumulation, manual and automatic reads, saves and replay with generated programs and available compatible cartridges. |
| [G23 · Profile development](g23.md) | Use disposable state forks, controlled pad input, WRAM comparisons and cursor tracking to suggest coordinates and export candidate profiles. | Recover known coordinates without hints, reject ambiguous results and leave live play untouched. Require verification before publication. |
| [G24 · Catalog expansion](g24.md) | Verify further games, regional releases and revisions. Share definitions only after testing each exact digest. | Record per-revision evidence for movement, clicks, bounds, transitions and unsupported modes. |
| [G25 · Community profiles](g25.md) | Add local import, export, validation and contribution guidance. | Reject invalid or executable profiles, resolve conflicts explicitly and allow removal. Test round trips without distributing cartridges or saves. |

## Cartridge expansion roadmap

Start with the original Super FX board used by Star Fox. Build a C
interpreter alongside LakeSnes and compile it into the same import-free
Wasm player. Select hardware by verified board characteristics. Keep title
names, ROM digests and pointing profiles out of the decision. Maintain
G25 as the comparison build for ordinary cartridges. Keep rejecting
unsupported boards in the public player until their compatibility checks
pass. Generated programs exercise the hardware before private game tests.

| Step | Work | Evidence to advance |
| --- | --- | --- |
| [G26 · Cartridge devices](g26.md) | Add per-cartridge state, board selection, bus ownership, timed events, IRQs and serialization. | A test device exercises CPU and DMA accesses, wait states, simultaneous interrupts, reset, hot swaps, rewind and prediction. Compare ordinary cartridges against G25. |
| [G27 · Super FX board](g27.md) | Describe the first board, ROM mirrors, shared work RAM, CPU registers, cache window and access grants. | Check header variants, unmapped reads, reset values, register side effects and ownership changes in both CPU and DMA paths. Keep development builds separate. |
| [G28 · Instruction interpreter](g28.md) | Implement the GSU registers, flags, prefix modes, arithmetic, branches and memory operations in C. | Compare generated instruction vectors and short programs against independent results. Cover pipeline-visible register changes. |
| [G29 · Pipeline and timing](g29.md) | Model instruction fetch, cache fills, ROM and RAM buffers, stalls, clock ratios, STOP and IRQ delivery. | Compare timestamped traces and hardware speed tests, including the first chip's cache behavior and simultaneous CPU requests. |
| [G30 · Pixel operations](g30.md) | Implement PLOT, RPIX, color modes, screen layout, pixel buffering and flushes. | Compare memory bytes and displayed test patterns after DMA to VRAM. Exercise partial tiles and read-after-write behavior. |
| [G31 · System integration](g31.md) | Run a local Star Fox cartridge through boot, menus and gameplay. | Record the tested revision, repeat a flight with deterministic inputs and compare video, audio and timing checkpoints against an independent emulator. |
| [G32 · Persistence and compatibility](g32.md) | Validate region timing, input, sound, save states, rewind, prediction and cartridge changes. | Restore in-flight work across scalar and SIMD builds. Publish only verified board support and document remaining limits. |
| [G33 · Super FX variants](g33.md) | Add later board layouts and Super FX 2 timing, RAM and clock options. | Test each variant independently and report per-revision results for additional locally supplied games. |
| [G34 · Profiling and optimization](g34.md) | Profile the new interpreter on desktop and mobile, then optimize measured bottlenecks. | Repeat correctness and ordinary-cartridge benchmarks. Report frame time, presentation, audio, download size and remaining device coverage. |

Use [the original cartridge layout](https://snescentral.com/pcbboards.php?chip=SHVC-1C0N5S-01),
[ares](https://github.com/ares-emulator/ares/tree/master/ares/sfc/coprocessor/superfx)
and [hardware speed tests](https://github.com/paulb-nl/sfx_speed_test)
as independent references. Preserve the MIT project and record provenance
for any imported material. Aim for less than 1% ordinary-cartridge slowdown,
under 100 KiB of added raw Wasm per module and under 5 ms on desktop or
12 ms on mobile per emulated frame on the tested Super FX workloads.
These are targets. Report noise and individual regressions. Keep stock
hardware speed and distinguish console refresh from a game's 3D frame rate.

## DSP-1 roadmap

This phase covers the cartridge math processor used by Super Mario Kart.
It is separate from the console audio DSP. Start with a command-level
implementation in C and use the same interpreter and player for every
title. Implement the observable register protocol, integer arithmetic,
state and latency. This approach requires no firmware file. Derive
constants from documented math or independently verified results and
record their provenance. Do not copy firmware, game data or code from
incompatibly licensed emulators. If a command requires an internal ROM
dump or instruction-level emulation, document that gap and decide on a
local firmware path and permissions before implementing it.

The [header and register reference](https://patrickjohnston.org/ASM/ROM%20data/snestek.htm)
and [physical cartridge inventory](https://snescentral.com/article.php?id=0166)
show why selecting a map and selecting a chip revision are separate
decisions. Use a documented DSP-1B arithmetic target first. Verify known
DSP-1/1A differences independently before claiming either revision.
Keep DSP-2, DSP-3 and DSP-4 separate. A title, digest or successful boot
must never decide the hardware model.

| Step | Work | Evidence to advance |
| --- | --- | --- |
| [G35 · Boards and ports](g35.md) | Select conventional HiROM and both LoROM layouts in an isolated probe. Map ROM, SRAM, status and data. Capture the first command and stop there. | Exercise both regions, CPU and DMA mirrors, reset, invalid headers, battery RAM, state interchange and device replacement. Check which port the supplied cartridge reaches. Keep the player on G34. |
| [G36 · Command protocol and timing](g36.md) | Implement byte and word transfer phases, ready and busy transitions, command lengths, result draining, aliases, aborts and repeated requests. Begin with signed multiply. | Compare timed bus traces against an independent reference. Cover low and high bytes, premature accesses, partial saves, invalid commands and DMA. Prove Super FX timing still works. |
| [G37 · Fixed-point arithmetic](g37.md) | Implement division by reciprocal, trigonometry, vector lengths, ranges and rotations. Specify signed shifts, intermediate widths, normalization, clipping and rounding. | Check boundary and randomized vectors, including zero, signed extrema, angle wrap, command aliases and known revision differences. Record error counts against independent results. |
| [G38 · Coordinate transforms](g38.md) | Add the three attitude matrices, objective and subjective transforms, scalar products and rotations in 3D. | Verify interleaved matrix updates, identity transforms, orientation, overflow, reset and restoration mid-command. |
| [G39 · Projection and raster output](g39.md) | Implement camera parameters, object projection, target coordinates and repeating raster coefficients. | Compare full scanline streams, horizon limits, stop and restart behavior, HDMA and mid-stream restoration. Account for remaining memory and diagnostic commands explicitly. |
| [G40 · System integration](g40.md) | Run a repeatable local Super Mario Kart route from reset through menus, race start and steering. | Compare command traffic, progress, controls, video, audio and timing with an independent emulator. Exercise two-player input. Keep all private inputs and derived assets local. |
| [G41 · Persistence and compatibility](g41.md) | Verify battery round trips, state versioning, rewind, prediction and hot swaps. Add player labels and diagnostics for verified layouts. | Check scalar and SIMD, both regions, browser storage, malformed states and other families. Require independent command and status evidence on each enabled map. Document untested titles, revisions and layouts before release. |
| [G42 · Profiling and optimization](g42.md) | Measure active races and DSP-1 work on desktop and mobile. Optimize only measured bottlenecks. | Repeat correctness, presentation and audio checks. Compare ordinary cartridges and Super FX with G34, include the G25 baseline, and report size, memory, frame times and regressions. |

Use generated cartridges for every stage. Keep unsupported layouts out of
the normal build. Distinguish agreement with another command emulator
from hardware evidence, especially when measuring ready times. The
[G34 measurements](g34.md) are the baseline for Super FX compatibility
and performance. Publishing remains a separate decision.

## SA-1 roadmap

The SA-1 adds a second 65C816-family processor with
shared memory and its own peripherals. Use the existing cartridge
interface and reuse LakeSnes instruction semantics where they fit.
Keep CPU registers, bus accesses, clocks, interrupts and wait states
separate. No external firmware is planned. The
[SA-1 overview](https://wiki.superfamicom.org/sa-1),
[register tables](https://patrickjohnston.org/ASM/ROM%20data/snestek.htm)
and [hardware observations](https://sneslab.net/wiki/SA-1_Hardware_Behavior)
are starting points. Record conflicts and test them independently.

Use generated programs throughout. The supplied Kirby Super Star USA
cartridge is the first local integration case. Its identity belongs in
the test harness only. Keep the player on G42 until G51. Use the same
scalar and SIMD configurations as G42 for isolated development builds,
with G42 controls. Keep the vendor snapshot unchanged.

| Step | Work | Evidence to advance |
| --- | --- | --- |
| [G43 · Board and host memory map](g43.md) | Recognize conventional SA-1 boards in a separate probe. Implement the SNES-side ROM banks, I-RAM, BW-RAM, protection, control and vector latches. Observe the first reset release without executing the second CPU. | Check header rejection, both regions, mirrors, remapping, host DMA, reset, battery, state interchange and swaps. Identify the first local handoff. Confirm G42 still rejects SA-1. |
| [G44 · SA-1 CPU and private bus](g44.md) | Instantiate a second CPU with SA-1-specific callbacks, reset vector and memory view. Cover native and emulation modes, internal RAM aliases, bitmap access and private register ownership. | Run small instruction programs from ROM and RAM. Compare register and access traces, width changes, stack wrap, decimal mode, WAI, STP and reset. Verify CPU isolation. |
| [G45 · Clocks and shared buses](g45.md) | Advance the second CPU on the master clock. Resolve conflicts on ROM, I-RAM and BW-RAM including host DMA and refresh. Preserve ordering within instructions. | Compare single-step and batched event traces, both access orders, FastROM, waits, contention and partial saves. Check long runs for drift in both regions. |
| [G46 · Interrupts, messages and timers](g46.md) | Connect both directions of control, IRQ and NMI, interrupt vectors, wait and wake, counters, compare modes and latches. | Test simultaneous sources, masking, acknowledgement, retriggering, vector selection, wrap and races with reset. Keep host IRQ sources independent. |
| [G47 · Arithmetic and bitstream unit](g47.md) | Add multiply, divide, cumulative sums, overflow and variable-length ROM reads with their completion timing. | Check signed limits, zero divisors, 40-bit wrap, premature reads, bit lengths, automatic advancement, bank crossings and mid-operation saves against independent vectors. |
| [G48 · SA-1 DMA](g48.md) | Implement normal transfers among allowed devices, address/count rules, trigger writes, CPU stalls and completion interrupts. | Verify byte order, lengths, mirrors, invalid combinations, protection, collisions with host DMA and interruption or restoration during a transfer. |
| [G49 · Character conversion](g49.md) | Implement both conversion paths, planar tile formatting, buffering and SNES DMA handshakes. | Compare generated 2-, 4- and 8-bit patterns to independent expected tiles. Check row strides, alternating buffers, cancellation and IRQ order. |
| [G50 · System integration](g50.md) | Replay a local route through Kirby Super Star startup, menus and active gameplay. Investigate the earliest difference at the bus or instruction level. | Compare progress, responsiveness, video, PCM, CPU handoffs and timing against a pinned reference. Label any unverified timing and additional cartridge coverage. |
| [G51 · Persistence and compatibility](g51.md) | Verify state versions for both processors, rewind, prediction, battery storage, replacement and diagnostics. Enable only verified boards in the local player. | Cross builds and regions, reject malformed or incompatible saves, restore in-flight transfers and pending interrupts, retest other families and browser storage. Record supported layouts and remaining gaps. |
| [G52 · Profiling and optimization](g52.md) | Measure active gameplay, CPU scheduling, shared memory and conversion costs on desktop and mobile. Optimize only measured bottlenecks. | Repeat correctness, presentation and audio checks. Report size, memory, frame times and changes from G42 for ordinary, DSP-1 and Super FX games. Retain the G25 ordinary baseline. |

An emulator comparison establishes regression evidence. Use hardware
measurements to resolve timing and protection questions. Publication
remains a separate decision.

## CX4 roadmap

Implement Capcom's CX4 at the instruction level. The SNES writes a
program base, page and starting PC. The chip executes 16-bit words
from the cartridge through two cache pages. This lets generated programs
exercise the same processor as the games, including unfamiliar entry
points. Generate the 1,024 internal 24-bit constants from the
[Fullsnes formulas](https://patrickjohnston.org/ASM/ROM%20data/snestek.htm)
and verify the result independently. Keep game code and firmware dumps
out of the project.

Start with the [two-ROM](https://snescentral.com/pcbboards.php?chip=SHVC-2DC0N-01)
and [single-ROM](https://snescentral.com/pcbboards.php?chip=SHVC-1DC0N-01)
LoROM boards. Use [ikari_01's hardware observations](https://forums.nesdev.org/viewtopic.php?t=14647)
for cache, bus, timing and interrupt tests. Track uncertainties from
[G12](g12.md#expansion-board-decisions) explicitly. Snes9x can check
host-visible results of known commands. Use instruction traces or
hardware observations for internal behavior and cycle counts.

| Step | Work | Evidence to advance |
| --- | --- | --- |
| [G53 · Board and host memory map](g53.md) | Add an isolated probe for header detection, ROM selection, shared RAM, register aliases, vectors and idle status. Capture the first host request without running the chip. | Exercise both sizes and regions, host DMA, reset, invalid loads, snapshots and swaps. Trace local Mega Man X2 startup. Verify G52 rejection and existing cartridge behavior. |
| [G54 · Instruction interpreter](g54.md) | Implement the register file, 24-bit ALU, flags, multiplier, shifts, branches, calls and internal RAM in isolation. | Step generated programs through signed limits, flag changes, stack wrap, byte lanes, skips, STOP and reset. Compare registers and control flow with independent vectors. |
| [G55 · Data ROM and program cache](g55.md) | Verify the constant table, implement table reads and fetch code through two tagged 512-byte pages. Handle explicit loads, locks, misses, page rollover and returns. | Check all constants against an independent digest, exercise both page boundaries and locked misses, and replay the first local entry in isolation. |
| [G56 · Clock and cartridge bus](g56.md) | Schedule the 20 MHz processor on the console clock. Model cache fills, pending reads and writes, wait states, bus ownership and vector substitution. | Check measured instruction and transfer costs, early reads, CPU and SNES DMA contention, single-step versus batched runs and drift in both regions. |
| [G57 · DMA, suspension and IRQ](g57.md) | Implement CX4 transfers and invalid routes, timed and indefinite suspension, resume, stop, pending status and IRQ acknowledgement. | Check byte order, lengths, simultaneous events, interrupt masking, reset and restoration during transfers. Compare command outputs and host polling traces. |
| [G58 · System integration](g58.md) | Replay Mega Man X2 from cold boot through responsive gameplay and visible CX4 effects. Add X3 when available. | Compare input response, frames, PCM, commands and shared RAM with a pinned reference. Trace the first divergence. Report untested titles and regions. |
| [G59 · Persistence and compatibility](g59.md) | Validate versioned snapshots, prediction, rewind, browser storage, diagnostics and cartridge replacement. Enable verified layouts in the local player. | Restore pending work across scalar and SIMD, reject corrupt and mismatched states, verify no battery allocation and rerun other families across browsers. |
| [G60 · Profiling and optimization](g60.md) | Measure gameplay, cache fills, transfers and interpreter costs on desktop and mobile. Optimize measured bottlenecks. | Repeat correctness checks and report paired timings, size, memory, presentation and audio with G52 controls and the G25 ordinary baseline. |

G53–G58 used isolated probes while the player stayed on G52.
Both Wasm builds have generated coverage. The only retail check uses
Mega Man X2 USA revision 0. Keep cartridge identities in the harness
and the vendor snapshot untouched. Add an X3 replay and hardware traces
when available. Publication requires a separate decision.

## S-DD1 roadmap

**G61–G67 are complete locally.** [The player](g66.md) supports
two S-DD1 board layouts experimentally. The [4,400-frame replay](g65.md)
covers **Street Fighter Alpha 2 USA revision 0** (4 MiB, no SRAM).
The [6 MiB layout](g61.md) with 8 KiB of battery-backed SRAM has
generated coverage. Add a **Star Ocean** retail replay when a local
copy is available. The original payload length and winning header
select the board. Cartridge digests stay in the replay harness.

S-DD1 maps ROM and streams decompressed bytes on the cartridge bus.
The SNES DMA controller owns transfer order, destination writes and
elapsed console time. For a qualifying fixed-source transfer, the
host keeps reading the same address while the cartridge advances
its own compressed input cursor and returns one byte per read.
No graphics packs, external firmware or game-specific patches are needed.

Use [Fullsnes](https://patrickjohnston.org/ASM/ROM%20data/snestek.htm)
for the board and register overview, [Near's hardware observations](https://forums.nesdev.org/viewtopic.php?t=14156)
for mirrors and register readback, and [Andreas Naive's algorithm description](https://wiki.superfamicom.org/s-dd1)
for the decoder. Compare generated streams with
[pinned ares](https://github.com/ares-emulator/ares/tree/99a40a48677075c4b6b120ef69c656fe48fbed98/ares/sfc/coprocessor/sdd1)
and gameplay with [pinned Snes9x](g31.md#repeat-the-checks).
[Snes9x decodes a block up front](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/dma.cpp#L127-L158).
The [decoder comparison](g62.md) and [gameplay replay](g65.md)
cover independent software references. Hardware traces are still
needed for disputed channel behavior, window boundaries and timing.
The first stage draw differs from Snes9x with identical inputs.
See [G65](g65.md) for the comparison with the same stage.

| Step | Work | Evidence to advance |
| --- | --- | --- |
| [G61 · Board and host memory map](g61.md) | Probe mode `$32`, types `$43` and `$45`. Map the boot ROM, SRAM aliases, channel masks at `$4800–01` and four 1 MiB ROM windows at `$C0–FF` selected by `$4804–07`. Trace the first armed transfer without decoding it. | Check both layouts and regions, reset, register masks and mirrors, unmapped reads, invalid headers, swaps and ordinary DMA. Record the local channel, source, bank selection, destination and count. Confirm G60 still rejects S-DD1. |
| [G62 · Streaming decompressor](g62.md) | Build a standalone decoder with a bounded input reader, eight Golomb bit generators, adaptive probability states, context histories and planar or packed byte output. | Compare all 16 header combinations against independent vectors. Cover codeword boundaries, long runs, odd lengths, pending byte pairs, restart and chunked reads. Decode the first local stream in isolation. |
| [G63 · DMA channel selection](g63.md) | Observe writes to `$43x2–6` for all eight channels and trace launches at `$420B`. Match the programmed source and count with both enable masks. Separate the cartridge latches from live DMA counters. | Trace fixed, incrementing, decrementing and reverse transfers, CPU reads, HDMA, overlapping sources and multiple armed channels. Check rearming, completion flags and a zero count of 65,536 bytes. |
| [G64 · Bus integration and timing](g64.md) | Feed decoded bytes into the existing DMA byte path. Resolve compressed input through the current ROM map. Guard direct page reads and DMA spans against bypassing active streams. | Compare destination bytes in WRAM and VRAM, CPU stalls and event order with and without shortcuts. Exercise bank and window crossings, refresh, HDMA interruption, cancellation and reset. Verify unaffected transfers against G60. |
| [G65 · System integration](g65.md) | Replay Street Fighter Alpha 2 through startup, character selection, the loading transition and a playable fight. Exercise movement and attacks. Add Star Ocean startup and gameplay when available. | Compare decompressed bytes, DMA requests, pictures, PCM, timing and input response with pinned references. Trace the first mismatch back to a source read or console event. Report coverage by revision and region. |
| [G66 · Persistence and compatibility](g66.md) | Version mapper, channel and decoder state. Validate before restore. Enable only verified layouts in the local player with board diagnostics and the appropriate battery controls. | Restore partially consumed streams in the harness and frame saves across scalar and SIMD. Reject corrupt and mismatched saves. Check rewind, prediction, browser storage, SRAM isolation, replacement and other boards in Chrome, Firefox and WebKit. |
| [G67 · Profiling and optimization](g67.md) | Measure scene loads separately from steady gameplay. Profile ROM mapping, decompression and DMA on desktop and mobile. Optimize only measured bottlenecks. | Repeat byte and frame comparisons. Report load latency, worst frames, mean and p95, presentation, audio, size and memory against G66. Use G60 controls for existing boards and retain G25 for ordinary cartridges. |

[G63](g63.md) observes DMA register writes once inside the controller.
The [DMA span shortcut](../core/dma_span.h) excludes fixed high-ROM
reads. G61–G65 used isolated scalar and SIMD builds while the local
player stayed on G60. The vendor snapshot remains unchanged.
Publication requires a separate decision.

## SPC7110 roadmap

**G68–G76 are complete locally.** [The player](g75.md) supports three
experimental layouts. [Generated scenes](g74.md) cover each one.
Super Power League 4 Japan revision 0 passed both diagnostics and
reached batting. The stadium appears 64 frames earlier than in Snes9x.
The other two games and physical hardware timing remain unverified.

The [loader](../web/loader.js) identifies both headers. The
[cartridge registry](../core/expansion.c) gates each layout by build.
Use the winning HiROM header, original payload length and verified
program ROM, data ROM and SRAM layout for admission. Keep game names
and digests in the replay harness.

| Mode / type | Hardware | Retail replay targets when available |
| --- | --- | --- |
| `$3A / $F5` | SPC7110 without a clock | Super Power League 4 through batting, Momotaro Dentetsu Happy pending |
| `$3A / $F9` | SPC7110 with Epson RTC-4513 | Far East of Eden Zero (Tengai Makyou Zero) |

Reuse the [cartridge bus](g26.md), [DMA timing tests](g64.md) and
[state validation approach](g66.md). SPC7110 needs its own decoder.
CPU and DMA reads at `$4800` and its bank `$50` alias consume the same
output stream. Keep S-DD1 channel selection specific to S-DD1. The
SNES DMA controller retains transfer order, destination writes and
console timing. Keep cartridge firmware and graphics packs out of
the player.

Use the [SPC7110 register notes](https://wiki.superfamicom.org/spc7110)
and compare generated traces with the pinned ares
[SPC7110](https://github.com/ares-emulator/ares/tree/99a40a48677075c4b6b120ef69c656fe48fbed98/ares/sfc/coprocessor/spc7110)
and [Epson RTC](https://github.com/ares-emulator/ares/tree/99a40a48677075c4b6b120ef69c656fe48fbed98/ares/sfc/coprocessor/epsonrtc)
implementations. Use [pinned Snes9x](g31.md#repeat-the-checks) for
independent gameplay comparisons. Record disagreements about register
side effects, invalid modes and timing pending hardware traces.

| Step | Work | Evidence to advance |
| --- | --- | --- |
| [G68 · Cartridge detection and memory mapping](g68.md) | Probe both headers. Separate program ROM and data ROM, map the three selectable windows at `$D0–FF` and implement SRAM and mapping controls at `$4830–34`. | Check mirrors, bank boundaries, missing pages, SRAM protection, reset, invalid headers and cartridge swaps. Confirm G67 still rejects both variants. |
| [G69 · Data ports and address generation](g69.md) | Implement `$4810–1A`, including the 24-bit pointer, adjustment, increment and control modes. | Compare bytes and register values after each access. Cover partial writes in both orders, signed steps, wrapping and differences between `$4810` and `$481A`. |
| [G70 · Arithmetic unit](g70.md) | Implement signed and unsigned 16 × 16 multiplication and 32 ÷ 16 division at `$4820–2F`. Model completion on the shared clock. | Check product, quotient, remainder and status before and after completion. Exercise zero divisors, signed overflow, reset and overlapping requests. |
| [G71 · Streaming decompression](g71.md) | Build a standalone decoder with bounded input, adaptive contexts and 1, 2 and 4 bits per pixel output. Preserve partially emitted tiles. | Match independent byte vectors for all three modes. Test tile boundaries, uneven reads, restart, truncated input and reserved mode 3. |
| [G72 · Bus integration and timing](g72.md) | Connect table lookup, seek, stride, count and status at `$4800–0C`. Route CPU and DMA reads through the same decoder and guard mapped reads and DMA spans. | Interleave port and bank reads. Compare WRAM and VRAM bytes, counters, stalls and event order with shortcuts on and off through refresh, IRQ, HDMA and cancellation. |
| [G73 · Real-time clock](g73.md) | Implement the optional Epson clock at `$4840–42`. Separate calendar state and serial access from the host time source. | Check initialization, read and write sequences, status, stop and resume, leap days, year rollover and power cycles. Verify the clock-free board exposes no RTC state. |
| [G74 · System integration](g74.md) | Replay startup, scene loading and interactive gameplay on both variants as local cartridges become available. Exercise calendar setup and a timed event on the RTC board. | Compare requests, decoded bytes, pictures, PCM, timing and input response with pinned references. Trace first differences and record coverage by revision and region. |
| [G75 · Persistence and compatibility](g75.md) | Version and validate mapper, arithmetic, decoder and optional clock state. Enable verified layouts experimentally in the local player with diagnostics and battery controls. | Restore mid-command, mid-tile and mid-calendar access across scalar and SIMD. Reject corrupt and mismatched saves. Check prediction, rewind, SRAM and RTC isolation, replacement and other boards in Chrome, Firefox and WebKit. |
| [G76 · Profiling and optimization](g76.md) | Measure loading and steady gameplay separately. Profile ROM mapping, data ports, decompression and DMA on desktop and mobile. Optimize measured bottlenecks. | Repeat byte and frame comparisons. Report latency, worst frames, mean, p95, presentation, audio, size and memory against G75. Use G67 controls for existing boards and retain G25 for ordinary cartridges. |

For G73, supply an explicit initial time and advance the calendar
from emulated time during play. Apply elapsed wall time once when
opening a battery save. Restoring a snapshot, rewinding, predicting
a frame or replaying recorded input must reproduce the saved timeline.
Test with a fixed clock and keep host time outside the Wasm core.

G68–G74 used isolated scalar and SIMD probes. G75 enabled the three
generated layouts in the local player. Other layouts remain disabled.
The vendor snapshot is unchanged. Publication requires a separate decision.

## S-RTC roadmap

**G77–G82 are complete locally.** The experimental player
accepts the Japanese release of **Daikaijuu Monogatari II** on the
[SHVC-LJ3R-01 board](https://snescentral.com/pcbboards.php?chip=SHVC-LJ3R-01).
G77–G80 used isolated probes. The [retail comparison](g80.md)
covers the opening, time entry, first minute, movement and menu. The
first read differs from Snes9x by 25 seconds. Later quests and hardware
timing remain unverified.

| Winning header | Mode / type | Original payload | Battery RAM | Sharp clock ports |
| --- | --- | --- | --- | --- |
| ExHiROM at `$40FFC0` | `$35 / $55` | 5 MiB | 8 KiB | Read `$2800`, write `$2801` |

Check the [cartridge sizes](https://superfamicom.org/info/daikaijuu-monogatari-ii)
before padding. Use the [Fullsnes mapping and register notes](https://patrickjohnston.org/ASM/ROM%20data/snestek.htm)
to design generated tests. Compare fixed-time traces against pinned
[ares Sharp RTC](https://github.com/ares-emulator/ares/tree/99a40a48677075c4b6b120ef69c656fe48fbed98/ares/sfc/coprocessor/sharprtc)
and [Snes9x S-RTC](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/srtcemu.cpp).
Record assumptions about the upper read bits, unknown commands,
invalid dates and reads spanning a second boundary. Emulator agreement
alone cannot settle hardware behavior.

The [player clock interface](../core/player.c) shares the
[G73 time model](g73.md) and [G75 persistence rules](g75.md). It
exposes 13 Sharp fields or 16 Epson fields. The browser seeds the clock
and applies elapsed wall time once on battery reopen. During play the
console clock advances both chips. Restore, rewind, prediction and
movies follow the emulated timeline. Host time stays outside Wasm.

| Step | Work | Evidence to advance |
| --- | --- | --- |
| [G77 · Cartridge detection and memory mapping](g77.md) | Probe the winning ExHiROM header, map the 4 MiB and 1 MiB ROM regions and SRAM, and reserve the clock ports. | Check reset vectors, the final MiB's mirrors, bank boundaries, copier headers, SRAM aliases, invalid layouts and cartridge swaps. Verify ordinary ExHiROM still works and G76 rejects S-RTC. |
| [G78 · Sharp register protocol](g78.md) | Model four-bit commands, read framing, 12 timestamp writes and 13 read fields including weekday. Keep side-effecting reads off direct memory paths. | Compare every access at a fixed date. Exercise command entry, clear, interrupted writes, repeated reads, reset, bank mirrors, DMA and adjacent open-bus addresses. |
| [G79 · Calendar and timing](g79.md) | Implement month and century encoding, weekday calculation, calendar rollover and fractional master-clock accumulation. | Check midnight, month ends, leap days, 1999–2000, 2100 and a tick during a serial transfer. Compare stepped and batched clocks on generated NTSC and PAL inputs. |
| [G80 · System integration](g80.md) | Run a generated cartridge that sets the clock, polls it and changes the display at a deadline. Replay startup, time setup, a timed event and gameplay on a local Japanese cartridge when available. | Compare register traces, WRAM, pictures, PCM, event frames and input response with pinned references. Locate first differences and record revision and retail coverage separately. |
| [G81 · Persistence and compatibility](g81.md) | Version and validate Sharp state, including partial transfers and fractional time. Generalize browser clock storage, preserve existing Epson saves and keep `.srm` exports SRAM-only. Enable the verified layout experimentally in the local player. | Restore across scalar and SIMD mid-transaction. Test corrupt saves, backwards host time, reopen, rewind, prediction, movies and swaps among Sharp, Epson and clock-free boards in Chrome, Firefox and WebKit. Confirm SRAM and calendar isolation. |
| [G82 · Profiling and optimization](g82.md) | Measure startup, clock polling, idle time and active play separately. Profile before optimizing and repeat correctness checks after each change. | Compare changes against G81. Use G76 for existing boards including SPC7110 and G25 for ordinary cartridges. Report desktop and mobile coverage, mean, p95, worst frames, presentation, audio, size and memory under the [measurement policy](#measurement-policy). |

Only the local replay harness identifies the retail image by digest.
Keep cartridges, saves, traces and screenshots out of Git and the
served site. Publication requires a separate decision.

## DSP-2 roadmap

**G83–G89 are complete locally.** The local player runs **Dungeon Master**
with a command-level implementation in C. It uses the [cartridge
interface](g26.md) and master-clock scheduler with a separate DSP-2
decoder, command state, transfer rules and timing. It requires no
DSP firmware. G83–G87 use isolated probes. G88 and G89 are experimental.

### Board and port selection

Start with the [SHVC-1B5B-02 boards documented for the US and PAL releases](https://snescentral.com/article.php?id=0322)
and the [reported cartridge capacities](https://superfamicom.org/info/dungeon-master).
The local USA image confirms the layout below. Verify the winning header
after removing any copier prefix and before padding the payload.

| Winning header | Mode / type | Original payload | Battery RAM |
| --- | --- | --- | --- |
| LoROM at `$7FC0` | `$20 / $05` | 1 MiB | 32 KiB |

The [loader](../web/loader.js) already labels this signature DSP-2.
The [registry](../core/expansion.c) checks DSP-2 before falling back to
DSP-1 for type `$05`. Invalid layouts leave the running cartridge
intact. Preserve the
[DSP-1 maps](g35.md) and rejection of DSP-3 and DSP-4. Keep titles
and hashes out of board selection.

The [pinned ares board map](https://github.com/ares-emulator/ares/blob/99a40a48677075c4b6b120ef69c656fe48fbed98/ares/System/Super%20Famicom/boards.bml#L172-L182)
places the DSP in banks `20–3F/A0–BF` at `8000–FFFF`. Test data at
`8000–BFFF` and status at `C000–FFFF`. The [pinned Snes9x map](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/memmap.cpp#L2665-L2670)
routes `6000–6FFF` and `8000–BFFF` to its handler in those banks.
Probe all three ranges and their neighbors separately. Document the
evidence for each alias and leave uncertain mappings explicit.

### Commands and verification

Use the [Fullsnes DSP-2 command list](https://patrickjohnston.org/ASM/ROM%20data/snestek.htm)
to design independent vectors. Compare supported exchanges with
[Snes9x](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/dsp2.cpp)
in a test-only adapter. Fullsnes lists add and subtract and flags a
multiply quirk. Snes9x omits add and subtract and returns a standard
product. Track those differences, odd scaling lengths and status
timing separately. Require hardware or independently validated traces
for hardware accuracy claims. Label estimates and unresolved commands.

| Step | Work | Evidence to advance |
| --- | --- | --- |
| [G83 · Cartridge detection and memory mapping](g83.md) | Probe the candidate layout, ROM and SRAM mirrors, reset vector and DSP ports. Stop at the first command. | Test NTSC and PAL, copier headers, malformed and ambiguous images, open bus, WRAM priority, CPU and DMA boundaries and cartridge replacement. Confirm G82 rejects the board and DSP-1 still loads. |
| [G84 · Command protocol and timing](g84.md) | Model command, length, payload, busy and result phases with bounded buffers. Start with `$03` transparent color. Investigate `$0F` resynchronization and idle reads. | Trace status and data before, at and after deadlines. Check premature access, partial output, unknown commands, reset, back-to-back requests and CPU/DMA interleaving. Compare stepped and batched clocks in both regions. |
| [G85 · Bitmap operations](g85.md) | Implement `$01` packed pixels to planar tiles, `$05` transparent overlay and `$06` pixel reversal. Retain the selected color between commands. | Test each of the 256 input bits of a tile independently. Check both nibbles, every transparent color, reversed pixel order, zero and maximum lengths, truncated payloads and repeated operations. Compare every output byte. |
| [G86 · Scaling and arithmetic](g86.md) | Implement `$0D` fixed-point scaling and investigate `$07` add, `$08` subtract and `$09` multiply. Specify length units, packing, widths, rounding and overflow. | Compare odd and even pixel counts, zero lengths, extreme ratios, signed boundaries and randomized vectors. Test a new command after each result. Record unsupported cases and reference disagreements by opcode. |
| [G87 · System integration](g87.md) | Run a generated scene that combines DSP output, VRAM DMA and controller input. When available, replay a local Dungeon Master cartridge from reset through party selection, movement and turns. | Compare command traffic, WRAM, pictures, PCM, frame timing and input response with pinned references. Locate the first divergence. Report retail region, revision and commands observed separately from generated coverage. |
| [G88 · Persistence and compatibility](g88.md) | Version and validate partial transfers, pending deadlines, unread results and transparent color. Enable verified layouts experimentally with player diagnostics and 32 KiB SRAM support. | Restore across scalar and SIMD at each phase. Reject corrupt states atomically. Check battery reopen, raw `.srm` round trips, rewind, prediction, movies and swaps with DSP-1 and ordinary boards in Chrome, Firefox and WebKit. |
| [G89 · Profiling and optimization](g89.md) | Measure startup, polling, bitmap processing, transfers and active play separately. Profile before changing the implementation. Keep side-effecting ports on the bus. | Repeat byte, frame and state comparisons after each change. Compare against G88, use G82 for existing boards and retain G25 for ordinary cartridges. Report desktop and mobile coverage, latency, throughput, audio, presentation, size and memory under the [measurement policy](#measurement-policy). |

The [US replay](g87.md) covers early play. PAL has generated coverage
only. [Command timing](g84.md) remains approximate. The [arithmetic
tests](g86.md) leave `$07` and `$08` unsupported. Scaling beyond the
input and the reported multiply quirk still need hardware evidence.
Keep private inputs, saves, traces and screenshots outside Git and the
served site. Publication requires a separate decision.

## OBC-1 and Super Scope roadmap

**G90–G98 are complete locally with generated cartridges.** Retail
verification of **Metal Combat: Falcon’s Revenge** remains pending.
The [OBC-1](https://sneslab.net/wiki/OBC-1) helps the game build sprite
tables in cartridge RAM. The [Super Scope](https://snes.nesdev.org/wiki/Super_Scope)
reports buttons through the controller port and aim through the PPU
counters. Test each independently before combining them. A plain LoROM
must be able to use the Scope, and an OBC-1 cartridge must still load
with two pads. G90–G96 used isolated scalar and SIMD builds. G97
enabled both features experimentally in the local player. G98 maps
the board’s fixed ROM pages.

### Cartridge and sprite tables

The [loader](../web/loader.js) already labels `$30 / $25` as `OBC1`.
Start with the [reported US and European layouts](https://superfamicom.org/info/metal-combat-falcons-revenge)
and [board components](https://fabiensanglard.net/snes_carts/).
Verify the winning header and original payload after removing any
copier prefix and before padding. Use the [G26 interface](g26.md).
Keep titles, digests and controller selection out of board admission.

| Winning header | Mode / type | Original payload | Battery RAM |
| --- | --- | --- | --- |
| LoROM at `$7FC0` | `$30 / $25` FastROM | 2 MiB | 8 KiB |

Probe `00–3F/80–BF:6000–7FFF` using the [pinned Snes9x map](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/memmap.cpp#L2690-L2694).
The [reference implementation](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/obc1.cpp#L11-L91)
uses a separate OBC-1 buffer and fills it on reset. Check whether
ordinary LoROM SRAM windows alias the object buffer, which writes
also update backing bytes, and what survives reset and power loss.
Record the evidence before choosing the battery layout. Keep uncertain
behavior explicit. Start with bus accesses and no scheduled processor
work or IRQ. The game initiates DMA into PPU object attribute memory
(OAM).

### Controller and beam timing

Extend [controller ports](g22.md) with an opt-in Super Scope on port 2.
Default to two gamepads. Keep port 1 available for a pad, including
Metal Combat’s two-player mode. Define how a port 1 mouse shares
pointer focus. Keep direct pointing mutually exclusive with the Scope.
No game-specific RAM writes, automatic attachment or calibration tables.

Use the [SNESdev report and receiver description](https://snes.nesdev.org/wiki/Super_Scope)
and [Snes9x button handling](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/controls.cpp#L2868-L2886)
as separate references. Start with a deterministic virtual receiver.
Convert absolute aim into a timed port 2 I/O pulse using the emulated
scan position. Keep the event independent of cartridge deadlines and
browser paint frequency. Compare the [reference coordinate offset](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/controls.cpp#L326-L340)
with calibration results. Document the treatment of dark targets,
forced blank and detection delay. Optical sensing, infrared noise and
exact CRT timing need independent evidence.

| Step | Work | Evidence to advance |
| --- | --- | --- |
| [G90 · Board detection and mapping](g90.md) | Add an isolated OBC-1 device to the [registry](../core/expansion.c). Resolve ROM, RAM, register windows and mirrors. | Confirm G89 rejects the candidate. Test NTSC and PAL, copier prefixes, malformed and ambiguous headers, reset vectors, FastROM timing, WRAM priority, open bus and replacement without disturbing the current game. |
| [G91 · Object addressing and attributes](g91.md) | Use `$7FF5` bit 0 to select RAM offset `$1C00` or `$1800` and `$7FF6` bits 0–6 to select a sprite. Expose four bytes at `$7FF0–$7FF3` and the packed high table at `$7FF4`. | Compare both tables and all 128 indices against independent vectors and a test-only reference. Read the packed byte, replace only the selected two bits and preserve the other three sprites. Check selector readback, direct RAM writes, `$7FF7` and reset. |
| [G92 · OAM transfers](g92.md) | Build a generated scene that edits both tables and transfers 512 low and 32 high bytes through `$2104` during VBlank. | Compare cartridge bytes, OAM and pictures. Check X high bits, size, overlapping sprites, table switches, DMA across register boundaries and byte versus optimized transfers. Run with pads only. |
| [G93 · Scope serial protocol](g93.md) | On a plain generated cartridge, implement the 16-bit report for Fire, Cursor, Turbo, Pause, offscreen and noise flags. Separate held buttons, queued edges and the shifted report. | Compare manual `$4016/$4017` polling with automatic `$421A/$421B` reads. Test bit order, idle signature, repeated strobes, partial and excess reads, simultaneous presses, one-shot versus turbo fire, disconnect and port 1 independence. |
| [G94 · Beam and counter latch](g94.md) | Extend the [I/O latch](../patches/g12-ports.patch) and [clock horizon](../core/quiet_clock.h). Model the effective pin alongside `$4201` writes, `$4213` reads and software latching at `$2137`. | Compare stepped and batched traces before, at and after the pulse. Verify `$213C–$213D` read phases and `$213F` flag clearing. Cover corners, missed shots, blanking, line and field boundaries, IRQ, DMA, HDMA and simultaneous cartridge events in both regions. |
| [G95 · Browser aiming and controls](g95.md) | Map mouse, pen and touch to the displayed game area. Offer a hideable crosshair, tap or hold to fire, separate Cursor, Pause and Turbo controls and an explicit offscreen shot. | Hit a generated target grid on main thread and worker. Test letterboxing, borders, hires, overscan, interlace, resize, rotation, fullscreen, multitouch, cancellation and focus loss. Keep the overlay out of emulated pixels and never clamp a miss to an edge hit. |
| [G96 · Integrated play](g96.md) | Combine the OBC-1 scene and Scope with moving targets. Replay available cartridges from reset through aim adjustment and active play. | Measure input, latch, report and visible hit frames. Compare WRAM, OAM, pictures and PCM with a pinned reference. Locate the first divergence. Verify calibrated hits, misses, sustained fire, pause and simultaneous pad input. Report generated and retail coverage separately. |
| [G97 · Persistence and compatibility](g97.md) | Enable verified features experimentally. Version device and input state, preserve pending pulses and partial reports, and record absolute aim, offscreen state, buttons and port changes in [movies](../web/playback.js). | Reject corrupt states atomically. Round-trip battery files and reopen progress. Check scalar/SIMD restore, rewind, prediction without duplicate shots, isolated movies, hot swaps, old pad and mouse states and recordings, and direct pointing in Chrome, Firefox and WebKit. |
| [G98 · Profiling and optimization](g98.md) | Measure board access, OAM DMA, idle and firing Scope, combined play and input-to-display latency. Profile before optimizing. Keep register accesses and latch events observable. | Compare against G97, G89 for existing boards and input paths, and G25 for ordinary cartridges. Repeat byte, event, frame, audio and state checks. Report desktop and mobile results, disabled overhead, size and memory under the [measurement policy](#measurement-policy). |

### Retail checks and release

Use generated fixtures throughout. When local cartridges are available,
try **Super Scope 6** or **Battle Clash** for independent controller
coverage. For Metal Combat, follow the [manual’s aim adjustment](https://www.world-of-nintendo.com/manuals/super_nes/metal_combat_falcons_reve.shtml),
enter the first battle and verify a saved record or progress after
reopening. Record each region and revision separately. Until then,
leave retail checks pending. Keep private ROMs, saves, captures and
traces outside Git and the served site. Publication remains a separate
decision.

## ST010 roadmap

**G99–G105 are complete locally.** [F1 ROC II: Race of Champions](roc.md)
(USA) now has retail coverage. **Exhaust Heat II** (Japan) remains pending.
The C implementation uses the [G26 cartridge interface](g26.md)
without an external firmware file. G99–G103 used isolated scalar
and SIMD probes. G104 enabled experimental support. The following
table records the original verification goals for each step.

### Board selection and shared RAM

Start with the [US board listing](https://snescentral.com/pcbboards.php?chip=SHVC-1DS0B-20)
and [pinned ares cartridge manifest](https://github.com/ares-emulator/ares/blob/99a40a48677075c4b6b120ef69c656fe48fbed98/mia/Database/Super%20Famicom.bml#L8592-L8623).
Verify this candidate against the winning header and original payload
after removing any copier prefix and before padding.

| Winning header | Mode / type | ROM exponent / payload | ST010 data RAM |
| --- | --- | --- | --- |
| LoROM at `$7FC0` | `$30 / $F6` | `$0A` / 1 MiB | 4 KiB on chip |

ST010 and ST011 share the signature. The [browser hint](../web/loader.js)
follows [Snes9x detection](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/memmap.cpp#L2218-L2235)
and labels exponent `$09` as ST011. Have the [registry](../core/expansion.c)
accept only verified ST010 layouts. Reject ST011, ST018 (`$30 / $F5`),
inconsistent sizes and ambiguous headers. Keep titles and hashes out of
admission. [Fullsnes](https://patrickjohnston.org/ASM/ROM%20data/snestek.htm)
describes battery-backed internal RAM whose capacity is omitted from the
header’s SRAM size. Test one physical 4 KiB store, including even and
odd byte access to its 16-bit words.

The [ares board map](https://github.com/ares-emulator/ares/blob/99a40a48677075c4b6b120ef69c656fe48fbed98/ares/System/Super%20Famicom/boards.bml#L272-L281)
places I/O at `60–67/E0–E7:0000–3FFF` and data RAM at
`68–6F/E8–EF:0000–7FFF`. The [Snes9x device map](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/memmap.cpp#L2702-L2712)
lists only the lower banks and its [board setup](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/memmap.cpp#L2968-L2984)
also installs standard LoROM SRAM windows. Probe these differences,
4 KiB repeats, data and status port aliases, and adjacent open bus.
Record the evidence for each mirror before enabling it.

### Command model and verification

Use the Fullsnes ST010 command description to test a command byte at
RAM offset `$0020` and a request flag in bit 7 of `$0021`. Observe when
inputs are sampled, results become visible and the flag clears. The
[pinned Snes9x handler](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/seta010.cpp#L353-L600)
requires a control write and completes commands synchronously. Check
that initialization sequence separately from execution timing. Use
independent vectors and a test-only reference adapter for result bytes.
Label timing estimates and unresolved behavior explicitly. Hardware
accuracy claims require hardware evidence or independently validated
traces.

| Step | Work | Evidence to advance |
| --- | --- | --- |
| [G99 · Board detection and memory mapping](g99.md) | Add an isolated ST010 device. Map FastROM, I/O and shared RAM. Trace startup to the first request. | Confirm G98 rejects the candidate. Exercise both video regions, copier prefixes, malformed headers, ST011 and ST018 rejection, reset vectors, RAM mirrors, WRAM priority, CPU and DMA boundaries and safe cartridge replacement. |
| [G100 · Command protocol and shared RAM](g100.md) | Model initialization, request, busy and completion on the [master clock](../core/quiet_clock.h). Start with a multiply probe. | Compare stepped and batched reads before, at and after completion. Test missing initialization, early reads, operand changes while busy, repeated triggers, unknown commands, reset and overlapping DMA. Separate transient control state from saved RAM. |
| [G101 · Fixed-point arithmetic and vectors](g101.md) | Implement heading `$01`, scaling `$03`, distance `$04`, multiply `$06` and rotation `$08`. Document table provenance, signed widths, rounding and wraparound. | Check zero vectors, axes, quadrant boundaries, extreme operands and randomized cases. Compare all changed bytes and verify unrelated RAM stays intact. Track reference disagreements, especially for `$01` and `$04`. |
| [G102 · Driver sorting, navigation and raster output](g102.md) | Implement placement sorting `$02`, opponent movement `$05` and Mode 7 raster tables `$07`. | Verify paired ranks and driver IDs, ties and count bounds. Trace repeated turns, heading wrap, waypoint changes and flags. Compare all 176 raster rows and input side effects, then feed the tables to the PPU through HDMA. |
| [G103 · System integration](g103.md) | Combine steering, opponents and Mode 7 output in a generated scene. Replay available retail cartridges from reset through race selection, the start, overtaking and a lap. | Compare command traffic, shared RAM, WRAM, positions, standings, pictures, PCM and input response with pinned references. Locate the first divergence. Report observed commands and coverage separately for each region and revision. |
| [G104 · Persistence and compatibility](g104.md) | Enable verified layouts experimentally. Version shared RAM, control state and pending work. Define the raw battery format and player diagnostics. | Verify reset, power cycles, battery export, import and reopen. Restore mid-command across scalar and SIMD without repeating work. Reject corrupt states atomically. Check rewind, prediction, movies, hot swaps and older saves in Chrome, Firefox and WebKit. |
| [G105 · Profiling and optimization](g105.md) | Measure startup, polling, arithmetic, opponent updates, raster generation and racing separately. Profile before optimizing. Preserve observable accesses and deadlines. | Compare against G104, G98 for existing boards and input paths, and G25 for ordinary cartridges. Repeat byte, event, frame, audio and state checks. Report desktop and mobile coverage, disabled overhead, size and memory under the [measurement policy](#measurement-policy). |

The [USA follow-up](roc.md) covers a qualifying lap, overtaking and
profile reopen. Reference timing differences remain unresolved. Keep ROMs,
firmware, saves, captures and traces outside Git and the served site.
Publication remains a separate decision.

## DSP-4 roadmap

**G106–G114 are complete locally.** Top Gear 3000 (USA) revision 0
is the first verified cartridge. Europe and [The Planet's Champ TG 3000](https://snes.nesdev.org/wiki/DSP_Expansion)
(Japan) remain untested. The host-visible commands use the
[G26 cartridge interface](g26.md) and require no external firmware.
G106–G112 used isolated scalar and SIMD probes. G113 enabled the
experimental board in the local player.

### Board selection and ports

Start with the [cartridge inventory](https://snescentral.com/article.php?id=0725),
the [Fullsnes DSP register tables](https://patrickjohnston.org/ASM/ROM%20data/snestek.htm)
and the [pinned Snes9x detection rule](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/memmap.cpp#L2087-L2095).
Verify this candidate against the winning header and original payload
after removing any copier prefix and before padding.

| Winning header | Mode / type | ROM exponent / payload | SRAM exponent / battery |
| --- | --- | --- | --- |
| FastROM LoROM at `$7FC0` | `$30 / $03` | `$0A` / 1 MiB | `$00` / none |

The [browser](../web/loader.js) already suggests DSP-4 for this pair.
Route it through a dedicated decoder in the [registry](../core/expansion.c)
before the general type `$03` DSP-1 check. Reject invalid candidates
without falling back to DSP-1 or replacing a running game. Keep titles
and hashes out of admission.

Use the [small LoROM wiring](g35.md#bus-behavior) as a hypothesis.
Check ROM in `00–1F/80–9F:8000–FFFF` and probe the adjacent `20–2F/A0–AF`
gap for open bus or mirrors. The [Snes9x map](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/memmap.cpp#L2677-L2680)
routes `30–3F/B0–BF:8000–FFFF` to DSP-4. Test data at `8000–BFFF`
and status at `C000–FFFF`, including both bytes of a CPU word access
at `$30:8000`. Record evidence for each mirror independently.

### Command streams and reference checks

Model each 16-bit command as a sequence of byte transfers. Keep the
low byte, input count, current projection step, unread output and next
deadline in the device. A drained output buffer can mean the DSP needs
another parameter for the **same command**. For example, after the
initial 44 bytes of `$0001`, test a road segment, an update, a turnoff
and termination before issuing a new command. Interpret control words
only at the steps that expect them.

Use independent vectors and a test-only adapter for the [15 commands
in the pinned Snes9x dispatcher](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/dsp4.cpp#L1821-L2013).
Compare every input request, returned byte and transition. Fullsnes
describes `$FFFF` after completion. The [reference ports](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/dsp4.cpp#L2016-L2051)
return `$FF` on empty data reads and a fixed `$80` for status. Its
handler also advances past an unread byte on a data write. Test those
behaviors separately from busy timing. Document provisional delays,
the [unverified reciprocal table](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/dsp4.cpp#L90-L112)
and any disagreements. Require hardware evidence or independently
validated traces for hardware accuracy claims.

| Step | Work | Evidence to advance |
| --- | --- | --- |
| [G106 · Board detection and memory mapping](g106.md) | Add an isolated DSP-4 device. Trace reset through the first complete command word. | Confirm G105 rejects the candidate. Exercise both regions, copier prefixes, malformed and ambiguous headers, reset vectors, FastROM clocks, mirrors, WRAM priority, CPU and DMA boundaries and safe swaps. Preserve DSP-1 and DSP-2 admission and DSP-3 rejection. |
| [G107 · Command protocol and timing](g107.md) | Implement low and high byte transfers, bounded input and output, status, busy and continuation phases on the [master clock](../core/quiet_clock.h). Start with signed multiply `$0000`. | Compare stepped and batched reads before, at and after deadlines. Cover partial words, premature reads, writes during output, unknown commands, reset, consecutive requests and CPU/DMA interleaving. |
| [G108 · Arithmetic and sprite bookkeeping](g108.md) | Verify the transforms in `$000A` and `$0011`. Implement row limits `$0003/$000E`, sprite table clear `$0005`, entry insertion `$000B` and high table output `$0006`. | Test signed extremes, nibble order, rounding and wrap. Check clipping, row saturation, packed X and size bits, all 32 high table bytes and state retained between commands. Leave uncertain command meanings explicit. |
| [G109 · Road projection](g109.md) | Implement single-player road `$0001` and turnoff `$0007` as resumable streams. Specify fixed-point widths, interpolation and scroll output. | Compare segment counts, destination pointers and every scanline for hills, curves, clipping and zero-length spans. Exercise `$8001` where defined, `$8000` termination, repeated updates and a fresh command afterward. |
| [G110 · Polygons and sprites](g110.md) | Implement polygon edges `$0008` and sprite projection `$0009` using the G108 object state. | Compare both polygon shapes, clipped windows, vehicle and terrain records, negative coordinates, size changes, occlusion and sprite limits. Feed the resulting tables through HDMA and OAM DMA and check pixels. |
| [G111 · Split-screen roads and lighting](g111.md) | Add multiplayer projection `$000D`, lit road `$000F` and lit turnoff `$0010`. | Alternate viewports and row limits. Compare color exchanges, channel rounding, segment boundaries and scanline tables, including empty spans. Verify that one viewport cannot corrupt the next. |
| [G112 · System integration](g112.md) | Combine steering, road and window HDMA, sprites and audio in a generated race. Replay available retail cartridges from reset through race selection, the start, turns, overtaking and a lap. Include two-player split screen. | Compare command traffic, WRAM, PPU transfers, pictures, PCM, sample counts and input response with pinned references. Locate the first divergence. Report region, revision, modes and observed commands separately. Four-controller input requires separate multitap work. |
| [G113 · Persistence and compatibility](g113.md) | Enable verified layouts experimentally. Version and validate partial words, buffered output, suspended projections, sprite state and scheduled work. Add player diagnostics. | Restore across scalar and SIMD at every pause, including mid-word and mid-result. Reject corrupt states atomically. Check reset, rewind, prediction, movies, older saves and swaps in Chrome, Firefox and WebKit. Confirm the player offers no cartridge battery file. |
| [G114 · Profiling and optimization](g114.md) | Measure startup, port traffic, projection, sprite processing and one- and two-player races separately. Profile before optimizing. Keep port side effects and deadlines observable. | Compare against G113, G105 for existing boards and input paths, and G25 for ordinary cartridges. Repeat byte, event, frame, audio and state checks. Report desktop and mobile coverage, latency, throughput, presentation, size and memory under the [measurement policy](#measurement-policy). |

Use generated fixtures throughout. The [USA revision 0 replay](g112.md) covers
the first championship circuit in one- and two-player modes. Keep ROMs, firmware, saves,
captures and traces outside Git and the served site. Publication
requires a separate decision.

## DSP-3 roadmap

**G115–G124 are complete.** [SD Gundam GX](g122.md) (Japan,
revision 0) provided the retail checks. G114 through G122 kept the
previous player’s rejection behavior. The [G123 player](g123.md)
enables mapper 16 behind the [G26 cartridge interface](g26.md).
The [implementation](../core/dsp3.c) requires no external firmware.
See [G122](g122.md) for the signed movement change and the additional
$00 and $01 commands inferred from combat.

### Board selection and memory map

The local header agrees with the [SHVC-1B3B-01 board inventory](https://snescentral.com/article.php?id=0935)
and the [Fullsnes DSP tables](https://patrickjohnston.org/ASM/ROM%20data/snestek.htm).
The unprefixed payload is 1 MiB, the reset vector is `$8436` and the
calculated checksum matches `$3888`. Use these last two values only as
local replay evidence.

| Winning header | Mode / type / maker | ROM exponent / payload | SRAM exponent / battery |
| --- | --- | --- | --- |
| FastROM LoROM at `$7FC0` | `$30 / $05 / $B2` | `$0A` / 1 MiB | `$03` / 8 KiB |

Match the [browser hint](../web/loader.js) and [pinned Snes9x rule](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/memmap.cpp#L2095-L2102).
Route this signature in the [registry](../core/expansion.c) before
DSP-1, which also uses `$30 / $05`. Validate the original payload after
removing a copier prefix and before padding. Reject malformed DSP-3
candidates without falling through to another board. Keep titles,
region, revision and game hashes out of mapper selection.

Probe ROM at `00–1F/80–9F:8000–FFFF`. The [reference map](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/memmap.cpp#L2672-L2675)
places DSP-3 in `20–3F/A0–BF`, including banks outside DSP-4's window.
Test data at `8000–BFFF` and status at `C000–FFFF`. Check the 8 KiB
SRAM mirrors in `70–7D/F0–FF:0000–7FFF`, WRAM priority at `7E–7F`,
other ROM mirrors and open bus. Record which aliases the game uses
and which remain mapping hypotheses.

### Command streams and reference checks

Use the [pinned dispatcher and ports](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/dsp3.cpp#L1017-L1097)
in a separate test adapter. Compare each bus access, including the
status before and after each byte. Start with reset data `$0080` and
status `$84`. An 8-bit opcode can lead to low-byte-first words or
further byte transfers. During [decode](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/dsp3.cpp#L362-L588),
the host supplies words when requested and reads results as they
become available. A request can interrupt a symbol midway through
its bits. Track the byte latch, transfer direction, command phase,
remaining bits and next deadline explicitly.

Treat the 13 dispatched opcodes as a starting point. Fullsnes lists
`$2F` as a version query returning `$0300`, while the pinned dispatcher
omits it. The roles of `$02/$0C/$10/$1C` and the diagnostic responses
need separate evidence. For `$1F`, distinguish the internal data ROM
from the game ROM. Document the provenance of any required constants.
Keep the reference implementation and firmware out of the player.
Record unresolved commands and timing estimates in the compatibility
report. Require independent hardware evidence for accuracy claims.

| Step | Work | Evidence to advance |
| --- | --- | --- |
| [G115 · Board detection and memory mapping](g115.md) | Add an isolated DSP-3 device and trace reset through the first port exchange. | Verify G114 rejection and the local header. Test both video regions, copier prefixes, malformed and ambiguous headers, mirrors, FastROM clocks, CPU and DMA crossings, SRAM isolation and safe swaps. Preserve DSP-1, DSP-2 and DSP-4 selection. |
| [G116 · Command protocol and timing](g116.md) | Model the data and status registers, byte and word phases, half-word flag and input requests on the [master clock](../core/quiet_clock.h). Start with `$0F`. | Compare reset, status polling, partial transfers, unexpected reads and writes, unknown commands and restart. Check CPU and DMA immediately before, at and after deadlines on stepped and batched clocks. Separate reference behavior from estimated delays. |
| [G117 · Coordinates and diagnostics](g117.md) | Implement dimensions `$06`, cell offsets `$03` and neighbor lookup `$07`. Characterize `$02/$0C/$10/$1C/$1F/$2F` and verify `$0F`. | Check independent small grids, six directions, odd and even columns, wrapping, invalid dimensions and exact result order. Record command lengths, termination, the data ROM transfer and discrepancies with documentation. |
| [G118 · Bitmap conversion](g118.md) | Implement `$18` as a counted stream of eight-byte groups converted to bitplanes. | Compare every output bit using single-bit patterns, stripes and repeated groups. Test zero and maximum counts, partial reads, reset and a fresh command. Verify a generated tile through VRAM DMA and rendered pixels. |
| [G119 · Decoder input and tables](g119.md) | Start `$38` with code and output counts, an MSB-first bit reader within each word, symbol construction and prefix tables. | Use independently encoded streams. Exercise every symbol update, both table widths and every bit split across input words. Bound table sizes and indices. Truncated or malformed input must never hang the emulator or read outside the device. |
| [G120 · Decoder output and restart](g120.md) | Complete `$38` literal output and two-part LZ references. Establish which expansion work belongs to the host. | Compare direction changes, 8- and 12-bit operands, remaining output counts and final reads with the reference. Pause between token words, reset mid-stream and decode a second stream. Check the reconstructed bytes in WRAM and VRAM. |
| [G121 · Hex-grid movement](g121.md) | Implement start cell `$3E` and the [multi-phase `$1E` search](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/dsp3.cpp#L591-L963). Exchange cell indices, terrain, costs and resulting weights. | Compare exact traversal order and `$FFFF` phase boundaries. Check hand-computed maps, obstacles, ties, map edges, repeated and expanding radii, changed origins and invalid cell indices. Bound storage and work per step. |
| [G122 · System integration](g122.md) | Combine decoding, graphics transfers, input, movement and audio in a generated scenario. Replay SD Gundam GX from reset through scenario setup, unit selection, movement, combat and an opponent turn. | Compare port traffic, WRAM, SRAM, PPU transfers, pictures, PCM, sample counts and response to input. Locate the first divergence. Replay identical port traffic against the isolated reference and report observed commands separately from generated coverage. |
| [G123 · Persistence and compatibility](g123.md) | Enable the verified layout experimentally. Version the device state and expose the raw 8 KiB battery file separately. Add player diagnostics. | Restore across scalar and SIMD mid-word, mid-symbol, between LZ words and during each search phase, including scheduled work. Reject damaged states atomically. Check in-game save and reopen, reset, import/export, rewind, prediction, movies, older states and swaps in Chrome, Firefox and WebKit. |
| [G124 · Profiling and optimization](g124.md) | Profile startup, port polling, decoding, bitplanes, movement searches and retail turns before selecting changes. Preserve each visible access and deadline. | Compare with G123, G114 for existing boards and inputs, and G25 for ordinary cartridges. Repeat byte, event, frame, audio and state checks. Report desktop and mobile coverage, disabled overhead, throughput, latency, presentation, size and memory under the [measurement policy](#measurement-policy). |

Keep ROMs, firmware, saves, captures and traces outside Git and the
served site. Publication requires a separate decision.

## ST011 roadmap

**The generated-test scope is complete through G134.** Retail
verification and player integration remain open. The target is [Hayazashi Nidan Morita Shougi](https://snescentral.com/chips.php?chiptype=ST011)
(Japan, revision 0). Run the chip's own shogi program on a reusable
µPD96050 interpreter. Keep the existing [ST010 implementation](../core/st010.c)
and its firmware-free loading path unchanged. A future test adapter
could use the interpreter to check ST010 independently.

### Board selection and memory map

With another game running, both G124 Wasm builds identify the local
cartridge as ST011, reject it and preserve the running state. The file
contains only the 512 KiB game ROM. Its reset vector is `$8003` and the
calculated checksum matches `$AEA7`. Use these values for replay records
only. The ST010 and ST011 headers share mode and type.

| Winning LoROM header | Mode / type | ROM exponent / unpadded payload | SRAM exponent |
| --- | --- | --- | --- |
| ST011 at `$7FC0` | `$30 / $F6` | `$09` / 512 KiB | `$00` |
| ST010 at `$7FC0` | `$30 / $F6` | `$0A` / 1 MiB | `$00` |

Split these candidates in the [registry](../core/expansion.c) and
match the [browser diagnostic](../web/loader.js). Check the original
length after stripping a copier prefix and before padding. Reject
ambiguous layouts, appended data and inconsistent sizes without
falling through to another mapper. Keep titles and ROM hashes out of
selection. Preserve the separate ST018 diagnostic for `$30 / $F5`.

Start with [Fullsnes](https://patrickjohnston.org/ASM/ROM%20data/snestek.htm)
data at `$60:0000`, status at `$60:0001` and 4 KiB of battery-backed
chip RAM at `$68:0000–0FFF`. The header declares no separate SRAM.
Probe the [ares board map](https://github.com/ares-emulator/ares/blob/99a40a48677075c4b6b120ef69c656fe48fbed98/ares/System/Super%20Famicom/boards.bml#L272-L281)
for I/O aliases in `60–67/E0–E7:0000–3FFF` and RAM mirrors in
`68–6F/E8–EF:0000–7FFF`. Compare the [Snes9x map](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/memmap.cpp#L2702-L2712).
Record observed accesses and unresolved mirrors separately.

### Firmware and verification

Use the [split firmware files](https://docs.libretro.com/library/bsnes/)
and the [ares word layout](https://github.com/ares-emulator/ares/blob/99a40a48677075c4b6b120ef69c656fe48fbed98/ares/sfc/cartridge/load.cpp#L376-L405).
Decode `st011.program.rom` as 16,384 little-endian 24-bit instructions
(48 KiB) and `st011.data.rom` as 2,048 little-endian 16-bit words
(4 KiB). Validate both lengths and the pair's identity against verified
digests before replacing a cartridge. Request files locally for ST011
only. Keep firmware in session memory and exclude it from exports,
network requests, Git and the served site.

This round uses generated programs and data. The [initial cartridge
check](g125.md) reached the first status read without chip firmware.
[Port replay](g131.md), [system integration](g132.md) and
[browser persistence](g133.md) use synthetic programs. The test
suite combines hand-computed cases with a pinned
[ares processor](https://github.com/ares-emulator/ares/tree/99a40a48677075c4b6b120ef69c656fe48fbed98/ares/component/processor/upd96050)
in a separate test harness. Keep retail checks pending and preserve the
G124 player rejection until the firmware and gameplay checks pass.
The [Snes9x ST011 handler](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/seta011.cpp)
suggests a board transfer for command `$01`. Its constant status and
partial replies cannot validate timing or move selection. Let firmware
produce every response. Require independent hardware evidence for
accuracy claims.

| Step | Work | Evidence to advance |
| --- | --- | --- |
| [G125 · Board detection and memory mapping](g125.md) | Add an isolated ST011 device behind the [G26 interface](g26.md). Trace reset to the first chip access. | Repeat G124 rejection checks. Exercise copier prefixes, malformed headers, FastROM, mirrors, open bus, WRAM priority, CPU and DMA crossings and safe swaps. Recheck ST010 and ST018 selection. |
| [G126 · Firmware loading and test harness](g126.md) | Define the local file pair, a separate generated test input and an instruction trace shared with the reference harness. | Verify byte order and first and last words. Reject missing, truncated, swapped, mismatched and ST010 files atomically. Run generated fixtures without private files. |
| [G127 · Instruction execution and control flow](g127.md) | Implement reset, registers, fetch, decode, immediate loads, conditional jumps, calls and returns. | Compare the program counter, stack and registers after each instruction. Cover taken and untaken branches, page boundaries, wraparound and reset during execution. |
| [G128 · Arithmetic and parallel operations](g128.md) | Implement both accumulators, flags, multiplier, shifts, data addressing and simultaneous register transfers. | Check signed extremes, carry, overflow, product latency, pointer updates, ROM and RAM boundaries and instructions that read and write the same register. Compare complete instruction traces. |
| [G129 · Host interface and shared RAM](g129.md) | Connect data and status ports, request and half-word flags, byte mode and the shared 2,048-word RAM. | Run generated host and chip programs together. Check polling, both transfer directions, interrupted words, reset, even and odd byte writes and visibility from both processors. |
| [G130 · Clock synchronization](g130.md) | Start with the [ares 15 MHz estimate](https://github.com/ares-emulator/ares/blob/99a40a48677075c4b6b120ef69c656fe48fbed98/mia/medium/super-famicom.cpp#L354-L359). Carry fractional cycles on the [master clock](../core/quiet_clock.h) and synchronize before visible accesses. | Compare stepped and batched execution on NTSC and PAL. Test CPU and DMA accesses around request changes, simultaneous RAM access, long searches and polling without starving the host. |
| [G131 · Shogi protocol](g131.md) | Trace initialization and board exchanges with verified local firmware. Test the hypothesis that `$01` accepts 128 bytes containing nine rows of nine squares at a ten-byte stride. | Compare requests, status changes, payloads, RAM and results with the independent interpreter. Record the first divergence and distinguish observed commands from generated cases. |
| [G132 · System integration](g132.md) | Combine generated host, chip, video, audio and input tests. Replay the Japanese cartridge from reset through game setup and several turns from two different openings. | Verify legal, position-dependent computer replies, matching board updates and return of control. Compare bus traffic, WRAM, chip RAM, frames, PCM and sample counts. Record coverage of captures, drops and promotions. |
| [G133 · Persistence and compatibility](g133.md) | Enable the verified layout experimentally with local firmware selection. Bind versioned states and movies to the firmware identity. Expose the 4 KiB battery file separately. | Restore across scalar and SIMD mid-transfer and during a search, including fractional time. Check save and reopen, reset, rewind, prediction, movies, older states and swaps in Chromium, Firefox and WebKit. Reject damaged states or mismatched firmware without losing progress. |
| [G134 · Profiling and optimization](g134.md) | Measure interpreter dispatch, arithmetic, synchronization, polling and computer turns before choosing changes. Preserve visible timing and move selection. | Compare with G133, G124 for existing boards and G25 for ordinary cartridges. Repeat trace, gameplay, state and audio checks. Report turn latency, throughput, disabled overhead, memory, raw and Brotli sizes and desktop and mobile coverage under the [measurement policy](#measurement-policy). |

Keep retail files, saves, captures and traces private. Publication
requires a separate decision.

## ST018 roadmap

**The generated tests are complete through G144.** Retail and hardware
checks remain open. The target is the Japanese [Hayazashi Nidan
Morita Shougi 2 cartridge](https://snescentral.com/article.php?id=1025)
on board SHVC-1DE3B-01. The local game folder contains the first
Morita Shougi, which uses ST011. The probes reuse the
[G26 cartridge interface](g26.md), [G126 local firmware checks](g126.md)
and [G131 trace approach](g131.md). ST018 has its own ARM interpreter,
memory map and communication registers. The G124 player and G134
ST011 probes still build independently.

### Cartridge and processor memory

Start with a winning FastROM LoROM header at `$7FC0`, mode and type
`$30 / $F5`, and the [reported 512 KiB game ROM and 8 KiB save RAM](https://superfamicom.org/info/hayazashi-nidan-morita-shougi-2).
Use ROM exponent `$09` and SRAM exponent `$03` in generated fixtures.
Check the [ares subtype rule](https://github.com/ares-emulator/ares/blob/99a40a48677075c4b6b120ef69c656fe48fbed98/mia/medium/super-famicom.cpp#L789-L792)
for `$02` at `$7FBF` and verify the actual header before enabling any
retail layout. [Snes9x](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/memmap.cpp#L2209-L2216)
overrides the SRAM exponent to `$02`. Probe addresses 4 KiB apart
for aliasing and verify battery round trips before fixing the export
size. Keep titles, region and cartridge hashes out of mapper selection.

Match the [browser diagnostic](../web/loader.js) in the
[registry](../core/expansion.c). Distinguish SPC7110 (`$3A / $F5`)
and ST010/ST011 (`$30 / $F6`). Check the payload after copier prefix
removal and before padding. Reject ambiguous headers, truncated files
and appended firmware without replacing the running cartridge.

Use the [ares board map](https://github.com/ares-emulator/ares/blob/99a40a48677075c4b6b120ef69c656fe48fbed98/ares/System/Super%20Famicom/boards.bml#L592-L603)
to test high-half LoROM, low ROM mirrors in `40–6F/C0–EF` and save
RAM in `70–7D/F0–FF`. Check which device wins in the overlapping
high halves. Keep WRAM priority at `7E–7F`. On the
[ARM bus](https://github.com/ares-emulator/ares/blob/99a40a48677075c4b6b120ef69c656fe48fbed98/ares/sfc/coprocessor/armdsp/memory.cpp),
test these regions independently of the SNES save window.

| ARM base | Contents | Checks |
| --- | --- | --- |
| `$00000000` | 128 KiB program ROM | Reset vector, little-endian fetch, mirrors and ignored writes |
| `$40000000` | Communication registers and timer | Low byte, read effects, aliases and transfer order |
| `$A0000000` | 32 KiB data ROM | Byte and word reads, boundaries and mirrors |
| `$E0000000` | 16 KiB volatile work RAM | Deterministic power-on, reset retention and isolation from battery exports |

Validate local `st018.program.rom` and `st018.data.rom` against the
[published file sizes and digests](https://github.com/libretro/libretro-database/blob/master/dat/System.dat#L2429-L2431)
before replacing a session. Bind snapshots and movies to the pair's
SHA-256 identity. Keep firmware in session memory only. Use separate
generated fixtures for automated tests and benchmarks.

### ARM execution, communication and timing

Target [ARMv3 in 32-bit ARM mode](https://snescentral.com/chips.php?chiptype=ST018).
The [pinned ares adapter](https://github.com/ares-emulator/ares/blob/99a40a48677075c4b6b120ef69c656fe48fbed98/ares/sfc/coprocessor/armdsp/armdsp.hpp)
uses an ARM7TDMI core with ARM mode forced. Compare only instructions
common to the target. Exclude Thumb and later extensions. Record
uncertainty around 26-bit operation, exceptions and unmapped reads.
Use hand-computed cases alongside the external reference harness.

Model two one-byte mailboxes. Start with the [ares host registers](https://github.com/ares-emulator/ares/blob/99a40a48677075c4b6b120ef69c656fe48fbed98/ares/sfc/coprocessor/armdsp/io.cpp)
in `00–3F/80–BF:3800–38FF`, mirrored every eight bytes with bit 0
ignored. Reading `$3800` consumes an ARM reply. Writing `$3802`
posts a host byte and reading it acknowledges the signal. Reading
`$3804` returns status and writing bit 0 controls reset. Compare
status bits 0, 2, 3 and 7 with the additional bits 4 and 6 described
by [Fullsnes](https://patrickjohnston.org/ASM/ROM%20data/snestek.htm).
Keep unexplained bits and aliases visible in trace reports.

Use [21.44 MHz](https://github.com/ares-emulator/ares/blob/99a40a48677075c4b6b120ef69c656fe48fbed98/mia/medium/super-famicom.cpp#L323-L330)
and the [65,536-clock startup delay](https://github.com/ares-emulator/ares/blob/99a40a48677075c4b6b120ef69c656fe48fbed98/ares/sfc/coprocessor/armdsp/armdsp.cpp)
as reference assumptions. Compare the [21.47 MHz estimate](https://snescentral.com/chips.php?chiptype=ST018).
Measure timer countdown and expiry separately. The reference leaves
the expiry action unresolved. Require independent hardware evidence
for timing and interrupt claims.

| Step | Work | Evidence to advance |
| --- | --- | --- |
| [G135 · Board detection and memory mapping](g135.md) | Add an isolated ST018 device and generated LoROM cartridge. Trace reset to the first register access. | Confirm G124 and G134 reject ST018 safely. Exercise both regions, copier prefixes, malformed headers, FastROM, CPU and DMA boundaries, ROM and SRAM overlap, WRAM priority and swaps with SPC7110, ST010 and ST011. |
| [G136 · Firmware and ARM bus](g136.md) | Implement the local file pair, generated ARM fixtures, separate ROM and RAM regions and a pinned test-only reference adapter. | Check first and last words, byte order, mirrors, write protection and unmapped reads. Reject missing, swapped, truncated and wrong-chip files atomically. Run automated tests without private files. |
| [G137 · ARM control flow and processor modes](g137.md) | Implement reset, instruction fetch, pipeline refill, visible PC, condition codes, branches, link, banked registers and status registers. | Compare each instruction and fetch address. Exercise failed conditions, PC writes, nested calls, software interrupts, undefined instructions, exception return and reset during refill. |
| [G138 · Arithmetic and memory transfers](g138.md) | Add the barrel shifter, arithmetic, logic, multiply, byte and word transfers, swap and block transfers. | Compare flags, registers, ordered bus accesses and RAM after each step. Cover carry and overflow, shifts at 0 and 32, unaligned reads, writeback, overlapping registers and loading the PC. |
| [G139 · Mailboxes, reset and timer](g139.md) | Connect the SNES ports to ARM reads and writes at offsets `$00/$10/$20`. Implement signal acknowledgement, the three timer latch bytes and the start write at `$2C`. | Exchange generated requests and replies in both directions. Check empty reads, full mailboxes, simultaneous posts, repeated acknowledgements, partial timer writes, reset hold and release, and startup readiness. |
| [G140 · Clock synchronization](g140.md) | Account for ARM bus, internal and refill cycles on the [master clock](../core/quiet_clock.h). Carry fractional time and preserve pending operations across host accesses. | Compare stepped and batched NTSC and PAL runs. Schedule CPU and DMA accesses before, on and after readiness, timer expiry and mailbox changes. Check long polling loops and reset during active work. |
| [G141 · Protocol replay](g141.md) | Replay timestamped host traffic against the isolated ARM reference. Exercise generated board uploads and variable-length replies. | Compare every read, signal transition, payload and final RAM. Treat Fullsnes command `$AA` with 81 squares plus 16 bytes and the `$AF/$B0` length exchange as hypotheses. Record the first divergence. Require firmware traces before assigning retail command meanings. |
| [G142 · System integration](g142.md) | Combine generated ARM work with SNES input, video, DMA and audio. Keep a separate retail replay for the sequel. | Compare scalar and SIMD WRAM, chip RAM, SRAM, frames, PCM and sample counts. For retail, play several turns from two openings, verify legal position-dependent replies and return of control, and record captures, drops and promotions. |
| [G143 · Persistence and compatibility](g143.md) | Version CPU, pipeline, RAM, mailbox, timer, reset and clock state. Keep raw battery data separate. Test local firmware selection in isolated browser builds. | Restore across scalar and SIMD during startup, partial transfers and active calculation. Exercise rewind, prediction, movies, battery reopen, damaged states, wrong firmware and older cartridges in Chrome, Firefox and WebKit. Require verified retail play before enabling the player. |
| [G144 · Profiling and optimization](g144.md) | Profile dispatch, memory, synchronization, mailbox polling and sustained ARM computation separately. Optimize only measured costs. | Compare against G143, G134 for ST011, G124 for supported boards and G25 for ordinary cartridges. Repeat trace and state checks. Report overhead, throughput, latency, memory, raw and Brotli sizes and platform coverage under the [measurement policy](#measurement-policy). Keep generated timings separate from retail turn latency. |

Keep retail files, firmware, saves and traces outside Git and the
served site. Record generated and retail results separately. Publication
requires a separate decision. Follow ST018 with a compatibility review
across boards, including the [G134 ordinary-cartridge measurements](g134.md).
Revisit dynamic compilation only if profiles justify it.

## BS-X and Satellaview MCC roadmap

**Generated BS-X tests pass through G154.** The probes cover the
Japanese BS-X base cartridge layout with an empty slot or one local
8 Mbit memory pack. Retail acceptance requires a repeatable offline
session. Boot the town, launch a
pack program from the house, interact with it and reopen the same
town and pack after power-off. Track each step separately. A title
that needs a missing broadcast may stop after launch.

Start with an isolated [G26 cartridge device](g26.md) and generated
65C816 programs for the base ROM and pack. No BS-X BIOS or pack was
identified in the local game folder during planning. Keep generated
checks runnable without either file. Preserve the G124 public player
and the separate G134 and G144 probes. Record the cross-board baseline
in G145 and repeat it before considering a player change.

### Local media and board selection

Offer a local BIOS, an optional pack and an explicit choice to create
a blank pack. An empty slot and an inserted erased pack must produce
distinct results. Validate the [BS-X.bin firmware](https://docs.libretro.com/library/bsnes/)
in the host using its size and published identity. Normalize a proven
copier prefix before hashing. Keep the BIOS in session memory only.
Use explicit file roles and validate the whole selection before
replacing a running session. An invalid pack must leave the old
session and its saves intact.

Compare [Snes9x header checks](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/bsx.cpp#L1238-L1308)
at `$7FC0` and `$FFC0` with the [ares media loader](https://github.com/ares-emulator/ares/blob/99a40a48677075c4b6b120ef69c656fe48fbed98/mia/medium/bs-memory.cpp).
Treat a pack as media for the selected board. A filename, title or
header alone cannot establish that the pack contains a bootable game.
Keep ordinary LoROM, HiROM, SA-1 and other slotted cartridges distinct.
Defer standalone pack boot shortcuts, larger packs and add-on data
cartridges for other base games until their layouts have separate tests.

### Memory map and register behavior

Use the [BSC-1A5B9P-01 map](https://github.com/ares-emulator/ares/blob/99a40a48677075c4b6b120ef69c656fe48fbed98/ares/System/Super%20Famicom/boards.bml#L23-L34)
and [Fullsnes](https://patrickjohnston.org/ASM/ROM%20data/snestek.htm)
to build a table of expected bus owners. Check the first and last byte
of each window, its mirrors and the neighboring unmapped addresses.

| Component | Initial model | Checks |
| --- | --- | --- |
| Base ROM | 1 MiB, high halves of `00–3F/80–BF` when enabled | Reset vector, separate low and high enables, write protection |
| MCC | `00–0F:5000–5FFF`, bank selects a bit on data line 7 | Reset values, register aliases, pending writes, readback and commit |
| Battery SRAM | 32 KiB at `10–17:5000–5FFF` | Eight independent 4 KiB windows, retention and export |
| Download PSRAM | 512 KiB, movable windows in both mapping modes | Aliases, priority over the pack, warm reset and power loss |
| Memory pack | 1 MiB flash, initially probe `$C0:0000` | 32 KiB and 64 KiB bank mapping, write controls, absent media and open bus |
| Receiver | B-bus `$2188–219F` in banks `00–3F/80–BF` | CPU and DMA access, neighboring WRAM ports, disconnected behavior |

Keep pending and active maps separate. The [pinned ares MCC](https://github.com/ares-emulator/ares/blob/99a40a48677075c4b6b120ef69c656fe48fbed98/ares/sfc/coprocessor/mcc/mcc.cpp)
commits on bit 7 set at `$0E:5000`. [Snes9x](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/bsx.cpp#L607-L621)
applies a dirty map on a write to that port even with bit 7 clear.
Test both values, readback before commit and the very next opcode
fetch. Start with the ares rule and document disagreements. Check
unpopulated expansion windows and WRAM priority at `7E–7F`. Leave
uncertain IRQ sources and timing open pending hardware evidence.

### Flash and offline reception

Start with the [ares LH28F800SU model](https://github.com/ares-emulator/ares/blob/99a40a48677075c4b6b120ef69c656fe48fbed98/ares/sfc/slot/bsmemory/bsmemory.cpp).
Use a private working copy with sixteen 64 KiB blocks. Preserve the
input file. Keep flash contents and persistent metadata separate from
the town's SRAM and volatile PSRAM. Track mutations across rewind
and commit only confirmed changes to browser storage. Never persist
speculative frames or write to another pack's save.

Route the [receiver registers](https://github.com/ares-emulator/ares/blob/99a40a48677075c4b6b120ef69c656fe48fbed98/ares/sfc/expansion/satellaview/satellaview.cpp)
through the [B-bus](../vendor/lakesnes/snes/snes.c) in the integration
patches. Compare both [Snes9x streams](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/bsx.cpp#L843-L1060)
using generated packets. Distinguish an absent receiver, one with no
signal and a local test stream. Seed time explicitly and advance it
from emulated clocks so replay is independent of host time and time
zone. Defer live service emulation, broadcast archives and synchronized
SoundLink audio. Record any dependency on them in the compatibility report.

| Step | Work | Evidence to advance |
| --- | --- | --- |
| [G145 · Compatibility baseline and media selection](g145.md) | Record G124, G134 and G144 controls. Add an isolated BS-X loader and generated BIOS, blank pack and populated pack fixtures. | Match browser and core diagnostics. Test empty slots, wrong roles, malformed lengths, copier prefixes, ambiguous headers and failed swaps. Preserve ordinary and expansion cartridge behavior. |
| [G146 · Boot map and SRAM](g146.md) | Implement power-on decoding, BIOS mirrors, town SRAM, PSRAM and empty-slot reads. | Trace reset through the first MCC access. Check every fixed window, bus speed, open bus, WRAM priority and memory retention across reset and power cycles. |
| [G147 · MCC remapping](g147.md) | Implement pending and active registers, both bank modes, overlay priority and write controls. Invalidate affected [page mappings](../core/bus_map.h) and [DMA spans](../core/dma_span.h) on commit. | Compare generated register sequences and bus addresses with pinned ares and hand-computed cases. Exercise CPU fetch, DMA and HDMA across changes. Record the first difference from Snes9x. |
| [G148 · Pack reads and identification](g148.md) | Add flash array, identification, status, page buffer and return-to-array modes. | Compare command traces with ares. Check first and last blocks, mirrored addresses, absent versus erased media, disabled access, invalid sequences and reset. |
| [G149 · Programming, erase and timing](g149.md) | Implement byte and page programming, block locks, erase, ready and error flags. Schedule completion on the [master clock](../core/quiet_clock.h). | Check one-to-zero programming, failed writes, erase confirmation, neighboring blocks and reset during work. Compare stepped and batched reads around each deadline. Label provisional latencies. |
| [G150 · Receiver and clock](g150.md) | Add separate B-bus routing, channel selection, packet counters, prefixes, data, status and a deterministic time channel. | Exercise both streams, empty queues, channel changes, partial reads, DMA, acknowledgement and midnight rollover. Verify unchanged B-bus behavior with BS-X disabled. |
| [G151 · System integration](g151.md) | Run a generated base program that remaps the pack, launches code, displays a result and updates SRAM and flash. Track retail town boot and pack launch separately. | Compare scalar and SIMD traces, WRAM, PSRAM, flash, video, PCM and sample counts. With local media, record BIOS revision, town navigation, an offline launch, input response and any missing broadcast dependency. |
| [G152 · Persistence and replay](g152.md) | Version active and pending maps, flash commands, timers, receiver queues and memory. Bind states and movies to BIOS and initial pack identities, initial save contents and clock seed. | Restore across builds before commit, during erase and midway through a packet. Verify rewind, prediction, battery and flash reopen, damaged state rejection and isolation between packs. |
| [G153 · Browser and board compatibility](g153.md) | Exercise local selection, worker transfers, storage, export and cartridge changes in Chrome, Firefox and WebKit. Repeat the G145 controls. | Test cancellation, quota failures, reopen and swaps with ordinary, SA-1, SPC7110, S-RTC and SETA boards. Require verified retail town boot, offline play and persistence before enabling the tested layout in the player. |
| [G154 · Profiling and optimization](g154.md) | Measure boot, mapping changes, pack execution, flash polling and rewind separately. Optimize measured costs and repeat bus and replay checks. | Compare against G153 and the G145 controls, including G25 for ordinary cartridges. Report throughput, latency, memory, save size, raw and Brotli module sizes and platform coverage under the [measurement policy](#measurement-policy). |

Keep retail BIOS files, pack images, saves, captures and traces out
of Git and the served site. Publish generated evidence separately
from retail results. A public release requires a separate decision.

## Measurement policy

- Keep the vendor snapshot untouched. Apply integration patches in temporary
  directories and test the baseline, each flag individually and combinations.
  Record tool versions, flags, CPU, browser, module hash and raw timings.
- Use generated inputs or user-provided local files. Keep private ROMs, saves
  and derived screenshots outside Git and the served directory. Never fetch
  a cartridge on page load. Identify replays by a local digest when needed.
- Start comparisons at reset with identical pad masks. Compare WRAM, video,
  PCM and sample counts outside timed intervals. On divergence compare CPU,
  bus, PPU, APU, interrupts and DMA at finer boundaries. Reference agreement
  tests regression. Hardware test ROMs or independent traces establish accuracy.
- Warm each variant for 600 frames, rotate execution order over matching
  100-frame intervals and repeat unprofiled runs. Publish per-workload means,
  p95, paired wins, throughput ratios and both per-title and frame-weighted
  summaries. Profile separately. Report cold start, raw/Brotli bytes, peak
  memory, browser presentation cost, dropped frames and audio underruns.
- Test Chromium, Firefox, WebKit and representative phones/tablets as
  available. Publish missing coverage. Keep changes optional when gains are
  noisy, regressions unexplained or correctness evidence incomplete.

## Research backlog

Only revisit whole-scanline caches, GPU composition, component threads,
general polling-loop detection or dynamic Wasm compilation when profiles
justify their synchronization and invalidation costs. Optional frontend
work includes remapping, local libraries, shaders, recordings, debugging
and netplay. None of these requires per-cartridge code generation.
