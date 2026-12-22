# G12 Compatibility results

The [G12 player](g12.md) eliminated all 52,516 mismatches in a targeted
110,000-case CPU sample. That sample covers 11 opcodes in emulation mode.
It does not estimate the percentage of compatible titles. All cartridge
tests used generated programs. No physical SNES, commercial game corpus
or physical phone or tablet was tested.

## Independent instruction checks

[SingleStepTests 65816 v1](https://github.com/SingleStepTests/65816/tree/main/v1)
provides the inputs and expected results. Each file has 10,000 cases.
The two builds here use the pinned LakeSnes CPU alone, before and after
[the CPU patch](../patches/g12-cpu.patch). The [runner](../checks/vectors.py)
initializes the CPU through its flag setter, enforcing emulation widths
and stack page one. The [bus adapter](../checks/vectors.c) supplies the
recorded read bytes and compares the sequence of active addresses,
directions, writes, idle slots and ten final registers or flags. Idle
addresses and pin levels are outside the comparison. A case counts at
most once even if multiple values differ.

| Opcode | Instruction | Pinned mismatches | G12 mismatches |
| --- | --- | ---: | ---: |
| 00 | BRK | 10,000 | 0 |
| 02 | COP | 10,000 | 0 |
| 40 | RTI | 10,000 | 0 |
| 9A | TXS | 10,000 | 0 |
| 1B | TCS | 9,960 | 0 |
| 80 | BRA | 2,500 | 0 |
| B5 | LDA dp,X | 21 | 0 |
| B6 | LDX dp,Y | 17 | 0 |
| B2 | LDA (dp) | 0 | 0 |
| A1 | LDA (dp,X) | 18 | 0 |
| B1 | LDA (dp),Y | 0 | 0 |

For B2 and B1 the random sample did not distinguish the builds. The
targeted native check places the pointer at `$02FF`, with different high
bytes at `$0200` and `$0300`. It distinguishes all five addressing modes.
The indirect tests cover the wrap at aligned D in emulation and include
unaligned and native controls. Long indirect addressing and PEI are unchanged.

To reproduce, supply the 11 corresponding lowercase `xx.e.json` files
in a local directory. [Recorded hashes and counts](g12-data/vectors.json)
identify the exact inputs. The optional command writes
`build/g12/vectors.json` and fails on any G12 mismatch.

```sh
npm run g12:vectors -- /path/to/65816/v1
cmp docs/g12-data/vectors.json build/g12/vectors.json
```

## Targeted reproductions

`npm run g12:check` builds [native probes](../checks/compatibility.c)
on the G11 configuration and on G12 with and without page mapping.
All three passed their respective expectations. The G11 values keep the
regressions reproducible. The independent references below informed the
new expectations. They do not establish cycle accuracy on a console.

- **Interrupts and stack.** Enter from bank `$80` with decimal set.
  In emulation mode BRK and IRQ now take `$FFFE`, COP `$FFF4` and NMI
  `$FFFA`. Hardware interrupts stack B clear. The frame holds PC and
  status. RTI consumes three bytes and leaves the handler bank in place.
  Native mode still saves and restores the bank. TXS with X = `$AB`
  gives S = `$01AB` and TCS with A = `$2389` gives S = `$0189`.
  A taken BRA from `$80FF` to `$8100` costs 28 master clocks including
  fetches, up from 22, while native stays at 22. See the
  [W65C816S data sheet](https://www.westerndesigncenter.com/wdc/documentation/w65c816s.pdf)
  sections 2, 5 and 7, [Snes9x CPU operations](https://github.com/snes9xgit/snes9x/blob/master/cpuops.cpp)
  and [ares interrupt operations](https://github.com/ares-emulator/ares/blob/master/ares/component/processor/wdc65816/instructions-other.cpp).
- **Counter latch.** With standard pads `$4213` starts at `$FF`.
  Write `$45` to `$4201` at line 5, dot 25. Read `$2137` at line 6,
  dot 40. The I/O byte survives a state round trip. The first coordinates
  survive and `$213F` bit 6 remains set
  until read with bit 7 of WRIO high. Re-enabling the latch allows the
  second coordinates. Horizontal conversion still uses H divided by four.
  See [SLHV, STAT78, WRIO and RDIO](https://wiki.superfamicom.org/registers).
- **Controllers.** Read B repeatedly while strobe is high, change both
  pad masks and lower strobe twice. Both serial streams now contain the
  latest masks, four zero signature bits and then ones. Automatic reads
  still deliver the expected completed words. Their start phase and
  intermediate bits remain unverified. See [ares gamepad](https://github.com/ares-emulator/ares/blob/master/ares/sfc/controller/gamepad/gamepad.cpp)
  and [SNESdev controller reading](https://snes.nesdev.org/wiki/Controller_reading).
- **DMA and HDMA.** DMA from `$80:4210` leaves the NMI flag intact.
  Reading `$4016` leaves the pad shift register intact. Reverse DMA
  cannot write `$4200`. An HDMA table at `$00:4210` terminates without
  acknowledging NMI. The exclusions cover `$2100–21FF`, `$4000–421F`
  and `$4300–437F` in banks `$00–3F/$80–BF`. A read from `$7E:4210`
  still works. Blocked reads supply zero. A reverse transfer from
  WMDATA to WRAM stores zero without incrementing the port address.
  See [SNESdev DMA](https://snes.nesdev.org/wiki/DMA) and
  [ares DMA bus rules](https://github.com/ares-emulator/ares/blob/master/ares/sfc/cpu/dma.cpp).
- **Cartridge.** Write at `$F0:0012` and read at `$70:0012`. The two
  LoROM mirrors now work in both directions. The ExLoROM check tags the
  start and end of every 32 KiB bank, including WRAM overlap and lower
  mirrors. See [Snes9x map_LoROMSRAM and Map_JumboLoROMMap](https://github.com/snes9xgit/snes9x/blob/master/memmap.cpp)
  and the [layout and fork review](g12.md).

## Timing questions left open

[LakeSnes reports](https://github.com/angelo-wf/LakeSnes/blob/9db90b86e46a377609305e298dd92d71cd1d4c8a/bugs.md)
include mid-line rendering errors and freezes during SPC uploads.

- The raster probe sets a red backdrop, advances past H = 512 and
  enables forced blank at H = 514. The last pixel remains red on both
  builds. The PPU renders the whole line at one point. Correcting the
  counter latch leaves this limitation in place. A future renderer
  needs timed writes and independently checked span boundaries.
- 32,000 SPC idle clocks yielded 1,000 DSP samples. A generated IPL
  upload inserted 0, 1, 3, 7 or 15 CPU NOPs between each data byte and
  its index. All 20 combinations of delay, region and Wasm build produced
  nonzero echo-only PCM within 24 frames. This handshake did not reproduce
  the reported stalls. Sub-sample register timing, clock drift and other
  upload protocols remain open. No clock constants were changed.
- Two fields per configuration matched the existing region flag and
  totals for 262 NTSC or 312 PAL lines, an extra line on alternating
  interlaced fields, a four-clock reduction on alternating progressive
  NTSC fields and four extra clocks on alternating interlaced PAL fields.
  The check compares field totals. See [SNES timing](https://wiki.superfamicom.org/timing)
  and [line lengths](https://github.com/RigleGit/snes-specs/blob/main/snestimings.md).

## Wasm and browser results

All eight [G12 Wasm tests](../checks/compatibility.js) passed. The
[fixtures](../checks/boards.js) exercised all four permitted map modes,
both regions, optional copier headers, absent, volatile and battery-backed
RAM, WRAM priority, invalid or
tied headers and save restoration after replacement. Changing a version 3
state tag to 2 was rejected. Each of 19 unsupported board examples left
the previous serialized state unchanged. Both modules passed the 26
common tests. All eight G11 playback checks passed across modules.

The [G12 browser suite](../checks/compatibility-browser.js) passed in
Chrome 159.0.8154.113, Firefox 162.0 and WebKit 27.2 on Apple M1 Max.
Each engine ran the SIMD worker and forced scalar main-thread fallback.
A headered PAL ExLoROM remained live through five rejected boards.
After switching to NTSC LoROM, the same ExLoROM payload without its
copier header recovered the saved frame. Chrome also passed G11 playback
on three scheduling paths, G10 navigation checks and desktop and touch
viewport smoke tests on both modules.

```sh
npm run g12:build
npm run g12:check
npm test
RIPPLE_WASM=build/site/player-simd.wasm npm test
npm run g11:check
RIPPLE_RESULTS=build/g12 npm run g11:bench
# With Playwright, Chrome and the Firefox and WebKit binaries installed
RIPPLE_ENGINES=chrome,firefox,webkit npm run g12:browser
npm run g11:browser
npm run g10:check
```

Clang 21.1.8 built the G11 batch configuration plus `G12_COMPAT` and
the three compatibility patches. Rebuilding the G0, G10 and G11 Wasm
controls reproduced their prior hashes. Both G12 modules have zero imports.

| Module | Bytes | Brotli bytes | SHA-256 |
| --- | ---: | ---: | --- |
| Scalar | 133,533 | 33,882 | `964ecb3a6ebe84a59f08202ce35d911c935c2015d1d5efd68c2dc3ee6ba2c81a` |
| SIMD | 136,341 | 34,967 | `d4967db30f79896b6a8f0fcb7e1afaca9aac8382a963eb2f2247406ec297b8d5` |

The [G11 playback benchmark](../lab/playback.js) used Node v25.6.1 and
the generated videoSwitch workload on the same Mac. Each SIMD instance
warmed up for 600 frames. Execution rotated over nine matched 100-frame
blocks. The three committed states matched after every block. The p95
is the slowest block mean. [Raw timings](g12-data/playback.json) cover
only this workload and exclude drawing and storage. These runs did not
pair G12 against G11 for a speed comparison.

| Path | Mean ms/frame | p95 block ms/frame |
| --- | ---: | ---: |
| Core | 0.686 | 0.700 |
| Rewind history | 0.715 | 0.758 |
| History and one-frame run-ahead | 2.509 | 2.532 |
