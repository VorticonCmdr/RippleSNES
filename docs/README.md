# RippleSNES

A browser SNES player built on the LakeSnes C interpreter. The name is a
nod to the lake that started the ripples. One local Wasm module runs
supported cartridges. No ROM, per-game build or external service is required
to build the player. See the [work plan](work-plan.md).

The [cartridge expansion roadmap](work-plan.md#cartridge-expansion-roadmap)
covers the [G26 device interface](g26.md), [G27 Super FX board](g27.md),
[G28 instruction interpreter](g28.md), [G29 pipeline and timing](g29.md),
[G30 pixel operations](g30.md), [G31 system integration](g31.md),
[G32 persistence and compatibility](g32.md), [G33 variants](g33.md) and
[G34 profiling and optimization](g34.md).
The local player supports MARIO, GSU-1 and GSU-2 experimentally. Tests
cover Star Fox USA 1.2 through the first flight and Doom USA revision 0
through the opening of the first level. GSU-1 has generated program
coverage. Timing differences and full-game compatibility remain open.

The [DSP-1 roadmap](work-plan.md#dsp-1-roadmap) starts with
[G35 board and port tests](g35.md). The [G36 command protocol](g36.md)
adds timed transfers and signed multiplication. [G37 fixed-point
arithmetic](g37.md) covers reciprocals, trigonometry, 2D rotation,
range and distance. [G38 coordinate transforms](g38.md) adds persistent
attitude matrices, scalar products and 3D rotations. [G39 projection
and raster output](g39.md) advances the separate probe through the
first 600 frames of Super Mario Kart. [G40 system integration](g40.md)
verifies steering in solo and split-screen races. Split-screen timing
differs from Snes9x after acceleration. [G41 persistence and compatibility](g41.md)
enables experimental DSP-1 support in the local player. Both LoROM maps
and HiROM passed generated cartridge tests. Only Super Mario Kart USA
revision 0 has a retail game test, through the start of the first race.
[G42 profiling and optimization](g42.md) maps fixed DSP-1 ROM
pages for CPU reads and DMA. The report compares solo and split-screen
races, ordinary cartridges and Super FX.

The [SA-1 roadmap](work-plan.md#sa-1-roadmap) begins with the
[G43 board and host memory probe](g43.md). Kirby Super Star reaches
the first reset release. [G44](g44.md) steps the cartridge CPU
independently with its own memory map. [G45](g45.md) runs both CPUs
on a shared clock in the probe. [G46](g46.md) adds interrupt delivery
and timer wake-up. [G47](g47.md) adds arithmetic and variable-length ROM
reads. [G48](g48.md) adds normal DMA among ROM, I-RAM and BW-RAM.
[G49](g49.md) converts packed and unpacked pixels into SNES tiles.
[G50](g50.md) compares Kirby Super Star through the start of Green Greens
with Snes9x. [G51](g51.md) enables experimental SA-1 in the local player.
The original US cartridge is the only retail SA-1 test. Timing differs
from Snes9x. Other layouts have generated test coverage only.
[G52](g52.md) speeds up SA-1 memory reads and clock synchronization.
The report includes the cost to ordinary games and other expansion boards.

The [CX4 roadmap](work-plan.md#cx4-roadmap) covers two LoROM layouts,
the HG51B interpreter, program cache, clock, DMA and interrupts.
[G58](g58.md) compares Mega Man X2 USA revision 0 with Snes9x through
the factory entrance. [G59](g59.md) enables experimental CX4 support
in the local player. Retail PAL games and Mega Man X3 remain untested.
[G60](g60.md) measures the faster CX4 bus and interpreter against G59
and checks ordinary games and other expansion boards against G52.

The [S-DD1 roadmap](work-plan.md#s-dd1-roadmap) covers a 4 MiB ROM
and a 6 MiB board with 8 KiB of battery RAM. [G65](g65.md) checks
Street Fighter Alpha 2 USA revision 0 through a Versus fight.
[G66](g66.md) enables both layouts experimentally in the local player.
[G67](g67.md) maps ROM pages directly and compares the loading
transition and the fight separately. Star Ocean and retail PAL games
remain untested.

The [SPC7110 roadmap](work-plan.md#spc7110-roadmap) covers two
clock-free layouts and one with an Epson clock. [G74](g74.md) compares
generated interactive scenes with Snes9x. [G75](g75.md) adds validated
states and battery-backed time. [G76](g76.md) profiles ROM mapping,
decompression and DMA. Super Power League 4 Japan revision 0 passed
its diagnostics and reached batting. The 3 and 5 MiB layouts have
generated coverage only. See the [first-start instructions](../README.md#first-start-in-super-power-league-4).

The [S-RTC roadmap](work-plan.md#s-rtc-roadmap) covers the standalone
Sharp clock on the 5 MiB ExHiROM board. The [Japanese retail replay](g80.md)
passes date setup and reaches the cave. Snes9x reports 25 extra seconds
on the first clock read. Later events remain untested. [G81](g81.md)
keeps the Sharp and Epson save formats separate. [G82](g82.md) maps
the fixed ROM pages and measures setup and gameplay separately.

The [DSP-2 roadmap](work-plan.md#dsp-2-roadmap) covers 1 MiB LoROM
with 32 KiB of battery RAM. The [US replay](g87.md) tracks controller
input through the first resurrection. [G88](g88.md) saves partial
requests and unread results. [G89](g89.md) measures the fixed ROM
mapping. Status timing, scaling edges and the multiply quirk remain
unverified. Commands `$07` and `$08` are unsupported.

The [OBC-1 and Super Scope roadmap](work-plan.md#obc-1-and-super-scope-roadmap)
covers OBC-1 object tables and 8 KiB battery RAM on 2 MiB FastROM
cartridges. Choose [Super Scope on port 2](g95.md) for absolute aim.
Both are opt-in through the matching board header or controller
selection. [G96](g96.md) compares a moving target with Snes9x.
[G97](g97.md) describes the save and movie formats and [G98](g98.md)
measures fixed ROM mapping, beam timing overhead and presentation.
Retail testing remains pending.

The [ST010 roadmap](work-plan.md#st010-roadmap) covers the 1 MiB
FastROM board, all eight known commands and a [generated Mode 7
race](g103.md). The player uses a provisional 64-clock command delay.
[G104](g104.md) documents the 4 KiB battery file and pending requests
in save states. [G105](g105.md) compares ROM access and frame times.
The [F1 ROC II USA replay](roc.md) covers qualification and the
start of the final. Exhaust Heat II remains untested.

The [DSP-4 roadmap](work-plan.md#dsp-4-roadmap) covers the 1 MiB
FastROM board used by Top Gear 3000. The [USA replay](g112.md)
checks the first circuit with one and two controllers. All 15
commands have generated tests. [G113](g113.md) preserves projections
and unread bytes across saves. [G114](g114.md) measures fixed ROM
access. Timing uses a provisional eight-clock delay per command step.
This layout has no battery RAM and needs no external firmware.

The [DSP-3 roadmap](work-plan.md#dsp-3-roadmap) covers the 1 MiB
FastROM board with 8 KiB of battery SRAM. [G122](g122.md) follows
SD Gundam GX (Japan) from reset through automatic combat. [G123](g123.md)
preserves partial bit fields, command deadlines and movement weights.
[G124](g124.md) measures fixed ROM access. No external firmware is
required. Signed movement steps, combat arithmetic and the eight-clock
delay are provisional.

## Touch and mouse pointing

Build the current player with `npm run g124:build` and start it with
`npm run start:isolated`. Open [RippleSNES](http://127.0.0.1:5197/) and load a ROM.

For games with **native SNES mouse support**, open **Controller ports**,
choose **SNES mouse** and press **Resume**. The player suggests port 1
for Mario Paint and port 2 for finer control in Cannon Fodder on the
verified European releases. You can still select either port. Move the mouse or
slide a finger to steer. [G22 controls and tests](g22.md) cover
buttons, pointer lock, saves and recording.

For **Lemmings**, leave both ports set to **Gamepad** and check
**Direct pointing** below the screen. [G24](g24.md) covers USA
1.0 and 1.1, Europe, Japan and two separately tested modified dumps.
Use the pad to enter a single-player level. Drag or hold to aim, then tap
to press A. A mouse can aim and left-click. Choose **Configure pointer**
to change the tap, left, right and middle button mappings for this ROM.

Direct pointing is hidden for unmatched revisions and during recording or replay.
See the [G21 controls](g21.md), [G20 profile guide](g20.md) and
[profile catalog](../profiles/catalog.json). The plain build below still
produces the original reference player.

## Sharing pointing profiles

With a ROM open, choose the sliders icon and expand **Pointing profile**.
Import a JSON file for the current revision, export its built-in or local
profile, or remove a local override. Direct pointing starts off after a
change. Only enable profiles you trust. They can change game memory.
See the [G25 import and contribution guide](g25.md).

## Finding cursor coordinates

[G23](g23.md) uses a local pad recording and a ROM to find likely
cursor fields in disposable Wasm instances. Run `npm run g23:build` and
`npm run g23:discover -- --help` to get started. The tool exports an
unverified JSON draft. New or changed catalog entries require a review
report before the player build will include them.

## Overall performance

[G19 mapped reads](g19-results.md) improved throughput over G18
by **3.31% with SIMD** and **2.11% with scalar** on four recordings
in Chrome with rewind enabled. [Compare the two releases by workload](g19-data/comparison.html).

In Chrome on Apple M1 Max, G18 reached **6.58× the throughput of the
original LakeSnes Wasm**, or **6.50× with rewind history**, on four
recordings of NTSC Lemmings. See the [G18 benchmark and profile](overall-g18.md)
for the three-browser comparison, workload limits and hot functions.
The [interactive charts](overall-g18.html) open offline.

The [CPU read profile](read-profile.md) separates clock work,
access timing, DMA checks and data loads. Its [workload explorer](read-profile.html)
compares the G18 control and isolated experiments across desktop browsers.

The [G12 comparison](overall-results.md) measured 5.52× on the
same recordings, or 5.36× with rewind. The [G12 profile](profile-results.md)
measures where execution time goes and tests clock, memory, rewind
and rendering changes in isolated builds. [G13](g13-results.md) includes the clock and
memory changes and improves replay throughput by another 12.1% over
G12 with history. [G14](g14-results.md) adds bulk snapshot writes
and gained 2.6% over G13 on those replays. [G15](g15-results.md)
gained 0.95% over G14. Its larger gains on blank screens have little
bearing on scenes with active graphics. The [active rendering profile](render-results.md)
breaks down G15 video costs and measures three experiments that together
gained 4.2% on the recordings. [G16](g16-results.md) ships the
sprite shortcut and improved replay throughput by 2.67% over G15.
[G17](g17-results.md) caches decoded palette entries and gained
2.16% over G16 on the same recordings. [G18](g18-results.md)
reuses scanline priority ranks in SIMD and gained 0.66% over G17.

## Build and play

Use Python 3.10+, the patch utility, and a WASI SDK with Clang, wasm-ld
and wasi-libc. G0 was tested with LLVM 21.1.8 on Apple Silicon.

```sh
export WASI_SDK_PATH=/absolute/path/to/wasi-sdk
python3 build.py
python3 -m http.server 5196 --bind 127.0.0.1 --directory build/site
```

With a split installation, set `WASI_CC` to an absolute Clang executable
and `WASI_SYSROOT` to the directory containing the WASI include and lib
directories. The builder also recognizes a local, ignored `.tools/bin`
and `.tools/sysroot`. Only serve the generated `build/site` directory.
AudioWorklet needs loopback or HTTPS. Serve Wasm as `application/wasm`.

Open [RippleSNES](http://127.0.0.1:5196/), then choose **Open ROM** or
drop your own raw .sfc or .smc file. Press Play if the browser asks for
another gesture to enable sound. Your file stays in the browser. The
player makes no upload, ROM download or persistence requests.

- Standard LoROM and HiROM up to 4 MiB, ExHiROM up to 8 MiB. The loader
  expects multiples of 32 KiB with an optional 512-byte copier header.
  Unusual header encodings, interleaved dumps, archives and cartridges
  requiring coprocessors are outside G0. Compatibility varies by title.
- **G0 saves are temporary.** Restart retains cartridge RAM. Changing
  ROMs or reloading the page loses it. Use [G11](g11.md) for
  automatic battery saves, state slots, replay and playback controls.
- The player uses two standard gamepads, keyboard layouts shown in the
  controller panel and a touch pad with a P1/P2 selector. Player 1 uses
  arrows, Z/X for B/A, A/S for Y/X, D/C for L/R, Enter for Start and right
  Shift for Select. Space pauses or resumes.
- The 48 kHz audio queue paces the console at 60.1 fps for NTSC or 50 fps
  for PAL. The display presents the latest frame each refresh. The
  default output is 512 × 480. Compact builds also use 256 × 240.

## Build variants and tests

The default build keeps LakeSnes CPU, rendering and clock behavior. Every
variant applies a bounded cartridge loader to a temporary source copy.
Use `--mode1` and `--events` independently or together to opt into the
guarded renderer and event-driven clock. Each build replaces the local site.

```sh
python3 build.py
npm test
python3 build.py --mode1 --events
npm test
```

Node 20+ runs the cartridge tests without installing packages. The tests
generate a small controller and video program in memory. To run the optional
browser smoke test, install the locked Playwright dependency with `npm ci`,
have Google Chrome installed and run `npm start` in a separate terminal.
Then run `npm run test:browser`. Screenshots of the empty player go into
`build/`. The optional `RIPPLE_ROM` environment variable selects a private
cartridge for an additional audio check. Use one that plays audio within
30 seconds of reset.

## G1 correctness and benchmark suite

With a native C compiler installed, build the test matrix and compare
every frame against LakeSnes. Browser benchmarks also need Playwright
and Google Chrome.

```sh
npm run lab:build
npm run lab:check -- --self-test
npm run lab:bench
```

[Record your own replay](http://127.0.0.1:5196/?record) on the running
server. In this mode Restart clears cartridge RAM and starts a fresh
recording. See the [verification guide](g1.md) for private manifests,
failure traces and additional browser engines. The [G1 results](g1-results.md)
include profiles and raw measurements.

## G2 compiler and callback experiments

The [G2 guide](g2.md) describes the LLVM tools, optional Binaryen
installation and PGO training set. [Measurements](g2-results.md)
include startup, sizes, indirect calls and uncapped frame times.

```sh
npm run g2:build
npm run g2:check -- --self-test
npm run g2:bench
```

This leaves the site alone. To try the direct CPU and SPC700 bindings in
the player, run `python3 build.py --variant direct`. Restore the original
callback build with `python3 build.py`.

## G3 bus and DMA experiments

The [G3 guide](g3.md) covers the 8 KiB page map, DMA request checks,
channel masks and transfers between hardware events. The [G3 results](g3-results.md)
separate the DMA stress test from replay performance.

```sh
npm run g3:build
npm run g3:trace
npm run g3:check -- --self-test
npm run g3:bench
```

To try all four changes with the direct CPU and SPC700 bindings, run
`python3 build.py --variant direct --bus --guard --masks --span`.
The original callback player remains the default.

## G4 frame output

The [G4 guide](g4.md) describes the RGBA and compact framebuffer
interfaces. The [G4 results](g4-results.md) compare emulation time,
pixel traffic and browser canvas costs.

```sh
npm run g4:build
npm run g4:check -- --self-test
npm run g4:bench
npm run g4:bytes
npm run g4:canvas
```

Use `python3 build.py --video rgba` for direct RGBA at a fixed size.
For the compact player with G3 optimizations, use
`python3 build.py --variant direct --bus --guard --masks --span --video compact`.
The supplied browser player handles resolution switches automatically.

## G5 tiles and composition

The [G5 guide](g5.md) covers tile caching, brightness, windows,
layer priority and sprite lists. The [G5 results](g5-results.md)
compare the nine builds and report cache hits by bit depth.

```sh
npm run g5:build
npm run g5:trace
npm run g5:check -- --self-test
npm run g5:stats
npm run g5:bench
```

To build the compose player, run
`python3 build.py --variant direct --bus --guard --masks --span --video compact --brightness --windows --layers --sprites`.
Add `--tiles` to experiment with row caching.

## G6 scanline renderer

The [G6 guide](g6.md) explains the mode groups, per-line fallback
and differential tests. See [measurements](g6-results.md) for results
with the generic renderer, the shorter Mode 1 loop and the tile cache.

```sh
npm run g6:build
npm run g6:trace
npm run g6:check -- --self-test
npm run g6:stats
npm run g6:bench
```

Append `--scanlines hybrid` to the G5 compose command to build a player
covering all eight modes with a short loop for ordinary Mode 1 layers.
The original `--mode1` option remains available for comparisons.

## G7 WebAssembly SIMD

Build the SIMD player and its automatic G6 scalar fallback with
`python3 build.py --simd full`. The [G7 guide](g7.md) lists the
individual experiments, arithmetic checks and standalone mobile test.
See the [G7 results](g7-results.md) for measurements.

```sh
npm run g7:build
npm run g7:trace
npm run g7:check -- --self-test
npm run g7:bench
npm run g7:mobile
```

## G8 Time and audio

Build the optimized player and its scalar fallback with
`python3 build.py --simd full --timing fast`. This adds the event clock,
WAI batching, scheduled SPC timers and DSP changes to both modules.
See the [G8 guide](g8.md) for individual controls and the
[measurements](g8-results.md) for compatibility and timing results.

```sh
npm run g8:build
npm run g8:trace
npm run g8:check -- --self-test
npm run g8:bench
```

## G9 CPU interpreter

Build both SIMD and scalar paths with `python3 build.py --interpreter batch`.
This uses the G8 fast configuration and groups up to eight 65C816
instructions between returns to the frame loop. The
[G9 guide](g9.md) covers the alternative loop, dispatch tables,
mode specialization and predecoding. The [results](g9-results.md)
include startup, memory and throughput.

```sh
npm run g9:build
npm run g9:trace
npm run g9:check -- --self-test
npm run g9:bench
```

## G10 Browser scheduling

Build the G9 batch pair with worker scheduling and start a local
cross-origin isolated server.

```sh
npm run g10:build
npm run start:isolated
```

Open [the worker player](http://127.0.0.1:5197/). The worker reads
shared audio counters when available and sends frames to the page for
drawing. Ordinary static hosting uses transferred audio. For the lowest
measured input latency, try [the same core on the main thread](http://127.0.0.1:5197/?schedule=main).
See the [G10 guide](g10.md) and [browser measurements](g10-results.md)
for OffscreenCanvas, buffering, isolation headers and fallbacks.

```sh
npm run g10:check
npm run g10:bench
```

## G11 Saves and playback

```sh
npm run g11:build
npm run start:isolated
```

Open [the player](http://127.0.0.1:5197/) and load a local ROM. The
**Saves and playback** button opens battery import/export, save states,
recording, replay, speed and one-frame run-ahead. Pause for rewind and
frame advance. Battery saves and state slots stay in this browser on
this origin. Loading an older state or rewinding also restores its RAM.

See the [G11 guide](g11.md) and [verification results](g11-results.md).

## G12 Compatibility

```sh
npm run g12:build
npm run g12:check
npm run start:isolated
```

[G12](g12.md) adds emulation-mode CPU fixes, corrected controller
and counter latches, DMA restrictions, LoROM SRAM writes through bank
`$F0` and 8 MiB big-first ExLoROM. The player identifies several
unsupported expansion chips. G12 shares G11 battery saves and keeps
a separate state slot. See [tests and limits](g12-results.md).

## G13 CPU access shortcuts

```sh
npm run g13:build
npm run start:isolated
```

This optimized player uses the [G12](g12.md) controls, compatibility
fixes and state slots. Both scalar and SIMD builds accelerate short clock
advances and mapped reads. The stock reference remains the default build.
Use `npm run g13:pair` followed by `npm run g13:check` for an isolated
comparison against G12. See [measurements and reproduction steps](g13-results.md).

## G14 Rewind snapshots

```sh
npm run g14:build
npm run start:isolated
```

This optimized player keeps the G13 controls, battery saves and version 3
states. Both Wasm modules write arrays directly into the existing staging
buffer. See the [G14 measurements](g14-results.md) for snapshot,
run-ahead and normal playback costs.

## G15 Forced blank

```sh
npm run g15:build
npm run start:isolated
```

G15 fills forced-blank lines with opaque black
in both SIMD and scalar builds. All cartridges keep the same clock, video
modes, save format and controls. For an isolated comparison with G14, run
`npm run g15:pair` followed by `npm run g15:check`. The [G15 report](g15-results.md)
separates active graphics, blank screens and recorded gameplay.

## G16 Empty sprite groups

```sh
npm run g16:build
npm run start:isolated
```

G16 skips transparent groups of 16 pixels
when overlaying sprites. Both SIMD and scalar builds retain sprite
evaluation, overflow flags and G15 save compatibility. To compare the
players without overwriting `build/site`, run `npm run g16:pair`, then
`npm run g16:check` and `npm run g16:bench`. The [G16 measurements](g16-results.md)
include a fully occupied sprite test alongside recorded gameplay.

## G17 Decoded palette

```sh
npm run g17:build
npm run start:isolated
```

G17 decodes a palette entry on each completed CGRAM write.
Restoring a G16 save rebuilds the table from the saved words.
Both SIMD and scalar renderers keep the original five-bit color math.
Run `npm run g17:pair`, `npm run g17:check` and `npm run g17:bench` to
compare against G16 without overwriting `build/site`. The [G17 report](g17-results.md)
includes a stress test with full palette DMA and per-line HDMA.

## G18 Scanline setup and priority reuse

```sh
npm run g18:build
npm run start:isolated
```

The SIMD player reuses layer and sprite priorities while
the priority order stays the same. It still checks subscreen requirements
on every active line. Run `npm run g18:pair`, `npm run g18:check` and
`npm run g18:bench` to compare against G17 without overwriting `build/site`.
The [G18 report](g18-results.md) covers recorded playback and a
stress test that changes the priority order on every line. The release
keeps G17's scalar fallback. Use `npm run g18:bench -- --scalar` to
measure the experimental scalar renderer separately.

## G19 Mapped CPU reads

```sh
npm run g19:build
npm run start:isolated
```

Both Wasm modules now take a shorter path for mapped CPU reads when
the clock can advance without a hardware event, refresh or pending DMA.
The scalar player retains the G18 fallback renderer. The state format,
cartridge support and playback speed are unchanged.

Run `npm run g19:pair`, `npm run g19:check` and `npm run g19:bench`
to compare with G18 in isolation. Add `-- --scalar` to benchmark the
scalar fallback. The [G19 results](g19-results.md) include CPU
timing tests, cross-browser measurements and PAL mode repeats.

### Local network playback

The default server listens on loopback. For LAN play, use an HTTPS
certificate valid for your LAN address, with the key outside the site
directory. Replace the sample address and file paths with your own.

```sh
RIPPLE_HOST=192.168.1.20 RIPPLE_PORT=5198 \
RIPPLE_CERT=/path/to/lan.crt RIPPLE_KEY=/path/to/lan.key \
npm run start:isolated
```

Open the printed HTTPS URL on the other device. Its browser needs to
accept the certificate for audio and storage to work. Anyone who can
reach the server can fetch the player. ROMs are selected on each device.
Browser saves stay with the device and origin, including the port.
To serve the isolated comparison build, also set
`RIPPLE_SITE=build/g19/site` after running `npm run g19:pair`.

## Sources and licenses

- [LakeSnes](https://github.com/angelo-wf/LakeSnes/tree/9db90b86e46a377609305e298dd92d71cd1d4c8a)
  by angelo_wf and contributors. The unmodified snes directory and
  [MIT license](../vendor/lakesnes/LICENSE.txt) are included. The SDL and
  ZIP frontends are omitted.
- The [MIT-licensed](../LICENSE) wrapper, browser controls and optional hardware
  paths build on the earlier static recompilation experiments. The interpreter
  does not depend on a lifter, translated regions or a game manifest.
- [ares](https://github.com/ares-emulator/ares/tree/99a40a48677075c4b6b120ef69c656fe48fbed98/ares/component/processor/gsu)
  provided the GSU reference for G28 through G30 and the
  [HG51B reference](g54.md) for CX4 instructions. [G62](g62.md) also uses
  the ares S-DD1 decoder for independent checks. The SPC7110 decoder,
  register behavior and Epson clock also draw on this revision.
  [G78](g78.md) checks the Sharp serial protocol against ares.
  Super FX builds include the [ares notice](../core/ares.license.txt).
- [Snes9x](https://github.com/snes9xgit/snes9x/tree/e466fef5b122825090097eb78370638d554fd492)
  is the optional external reference for G31–G34, G36–G50, G53, G58, G65, G74 and G78–G80. It has its own
  [license](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/LICENSE)
  and is built separately for local tests. No Snes9x code ships in the player.
- Local fonts are Space Grotesk and IBM Plex Mono, distributed with their
  [Space Grotesk](../web/space-grotesk.license.txt) and
  [IBM Plex Mono](../web/ibm-plex-mono.license.txt) licenses.

[G0 verification and current limits](g0.md)
