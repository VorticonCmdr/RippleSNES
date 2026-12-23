# RippleSNES

[**Play RippleSNES in your browser**](https://www.decompile.tools/RippleSNES/)

RippleSNES is a browser-based Super Nintendo emulator built on
[LakeSnes](https://github.com/angelo-wf/LakeSnes). Choose **Open ROM**
or drop your own `.sfc` or `.smc` file onto the player. Play with a
keyboard, gamepad, touchscreen or mouse. Your ROM and saves stay on
your device. No games are included.

## It started with Lemmings

I wanted to experiment with LLVM. Could I take the 65C816 code from the
SNES version of *Lemmings*, translate it into LLVM IR and compile it
ahead of time to WebAssembly? I figured that doing the translation once
would give the game a head start over an emulator decoding the same
instructions every time a lemming took a step.

LakeSnes made it possible to try. Its C code already emulated the rest
of the console, and its CPU interpreter gave me a way to check my work.
I could feed the same controller inputs to both versions and compare
the picture, sound and memory as the game ran.

Eventually I could open *Lemmings* in a browser, click on a lemming to
make it dig and finish the first level with everyone rescued. Then I
compiled LakeSnes itself to WebAssembly to see how much faster my
version was.

## The benchmark that changed the project

**The interpreter won.** On the first level, my version took 11% longer
per frame in Chrome. I changed the compiler so it could keep longer
loops together. Across three recorded runs, the difference in average
frame time shrank to 0.24%. My compiler still needed a custom build
for every game. With LakeSnes I could just open another ROM.

Then I tried speeding up the graphics mode that *Lemmings* uses. On the
first level, the time to emulate a frame dropped from about five
milliseconds to two and a half. **Both versions got almost the same
speedup.**

So I started a second project. How fast could I make LakeSnes run in
a browser while keeping the ability to load different games into the
same player? I called it RippleSNES, a nod to the lake it came from.

## What came next

I kept the recorded games. They let me try a change to the way the
console keeps time, draws a row of pixels or reads memory, then check
whether the same lemmings still made it home. Small test programs
covered hardware features those recordings never touched.

In [the G18 benchmark](docs/overall-g18.md), RippleSNES emulated
**6.58 times as many frames per second** as the original LakeSnes Wasm
build across four recordings of NTSC *Lemmings* in Chrome on an Apple
M1 Max. That was an uncapped test. During play the game still runs at
the console's speed, with time to spare for features like rewind.

Going back to steering the *Lemmings* cursor with a D-pad made me miss
the mouse. In the original experiment, I'd made the cursor jump straight
to the spot I clicked by writing its coordinates into the game's memory.
RippleSNES now keeps those memory addresses
in optional [pointing profiles](docs/g25.md) for each supported game
revision. That same trick works with a tap on a tablet. For games like
*Mario Paint* and *Cannon Fodder*, RippleSNES can emulate the
[SNES mouse](docs/g22.md) the games already support.

Then I tried *Star Fox*. Its cartridge has a second processor, the
Super FX, that draws the game's polygons. That gave me a new test for
rewind. Could I save while the chip was halfway through writing pixels,
load the save in the other Wasm build and get the same flight back?
[The G32 tests](docs/g32.md) did that on the first flight over Corneria.
The next cartridge I tried was *Doom*. Its later Super FX chip has a
different memory map and a faster multiplier. With [G33](docs/g33.md),
I could walk into the first room, turn and fire.

Profiling those two games showed how much time the two processors spent
keeping in step. [G34](docs/g34.md) lets the Super FX finish several
steps between CPU accesses. On my Mac, Chrome ran the same two recordings
about 1.57 times as fast. Both games still run at their original speed
during play. Super FX support is experimental.

*Super Mario Kart* gave me a different puzzle. Its DSP-1 chip helps
calculate the view of the road. I could get through the menus, but as
soon as the race started, the road disappeared. The chip was still
waiting for the game to finish a command from the opening sequence.
[Tracing that exchange](docs/g40.md) got me onto the track. I can now
[rewind the race](docs/g41.md) and steer both karts in split-screen.

[Profiling the race](docs/g42.md) turned up a surprise. The player
spent much more time checking with the DSP-1 on every read of game code
than it spent calculating the road. The ROM stays in the same place
throughout the race, so the player can look up those addresses once
when it loads the cartridge.

DSP-1 support is experimental, and I’ve only tested the start of the
first race on the original US release.

*Kirby Super Star* brought a second CPU into the picture. Its SA-1
chip runs much of the same instruction set as the main SNES processor.
That meant I could reuse the interpreter. The tricky part was deciding
which CPU got to use shared memory first, even when one was halfway
through an instruction. Rewind had to remember that too.

The local build now has [experimental SA-1 support](docs/g51.md).
I tested the original US release through the opening of Green Greens.
Walking and jumping showed up one frame later than in Snes9x in the
[same short replay](docs/g50.md).

In *Mega Man X2*, the cartridge carries programs for another processor,
the CX4. The SNES tells it which program to run, then checks whether
the results are ready. Watching those requests led to a new test for
rewind. Could it pick up halfway through moving a sprite or loading
code? The [local player](docs/g59.md) now saves that work too. I tested
the original US release through the factory entrance. *Mega Man X3*
is still untested.

In *Street Fighter Alpha 2*, the SNES can read the same cartridge
address thousands of times and get a different byte each time. The
S-DD1 decompresses graphics as the console copies them. The
[Versus replay](docs/g65.md) checks those bytes from startup through
the first fight. *Star Ocean* uses a larger board with battery RAM.
So far I’ve tested that layout with generated cartridges only.

The SPC7110 adds another twist. Some cartridges also track the date
and time. Rewinding a minute of play should take the clock back a minute
too. [The experimental player](docs/g75.md) keeps the clock in the saved
timeline and accounts for time away when you reopen the cartridge.
I’ve also played through the first pitches in *Super Power League 4*.
The [replay](docs/g74.md) compares what RippleSNES and Snes9x read
from the cartridge, even when they reach the stadium at different times.

*Daikaijuu Monogatari II* uses a separate Sharp clock. The game asks
you to set the date and time before the adventure starts. In the
[Japanese cartridge replay](docs/g80.md), the party reached the
waterfall cave and the menu showed two minutes of play. The game and
the browser keep separate calendars. A [save state](docs/g81.md)
preserves the game clock down to the fraction of a second. Exporting
an `.srm` gives you the cartridge RAM alone.

In *Dungeon Master*, the cartridge helps draw the dungeon. Its DSP-2
can combine two layers of pixels and rearrange them into tiles the
console can display. I used the [walk to the first mirror](docs/g87.md)
to check each step, from moving the pointer to bringing Iaido back
to life. The US release has experimental support. Use the D-pad to
move the cursor and SNES **B** (keyboard **Z**) to click.

### Aiming with the Super Scope

The Super Scope gave me a different way to try pointing. A game can
read the trigger through the controller port and find the aim point
by asking where the TV beam was when the receiver saw it. In the
local build, a click or tap schedules that signal as the emulator
scans the picture. The [moving target test](docs/g96.md) combines
the Scope with OBC-1, the chip that helps *Metal Combat* put sprites
on the screen.

Open **Controller ports** and select **Super Scope** on port 2.
Click or tap to fire, or hold with **Turbo** enabled to repeat.
Right-click for **Cursor**. **Miss** sends an offscreen shot.
**Pause** sends the game's Scope button. You can hide the crosshair
in settings. The Scope works independently of the cartridge chip.
Both features are experimental and have only been tested with
generated cartridges so far.

### Steering with the ST010

The cartridge in *F1 ROC II* has a chip that can steer opponents,
sort the drivers and calculate how the track should look on each
scanline. I built a [small test race](docs/g103.md) to check those
jobs together. Pressing a button changes the view and lets the player
overtake an opponent. The local build runs all eight known ST010
commands without a firmware file. The [USA replay](docs/roc.md) of *F1 ROC II*
reaches the Moon City final. Timing is approximate. *Exhaust Heat II*
still needs retail testing.

### Drawing roads with the DSP-4

In *Top Gear 3000*, a single road command can last for many turns
between the console and the cartridge. The game reads a batch of
scroll values, sends another distance and asks for more. That made
a good test for save states. Loading one has to pick up at the next
byte, even in the middle of drawing a curve.

The [local USA replay](docs/g112.md) reaches lap two in both full
screen and two-player split screen. Choose **Championship**, then
**1 Player Full** or **2 Players**. Select **Race** after confirming
the names, then scroll to **Exit** in the shop. The default accelerator
is SNES **X**. Use save states to keep progress. This cartridge has no
battery RAM. Timing is approximate and later tracks remain untested.

### Finding a path with the DSP-3

In *SD Gundam GX*, the console asks the cartridge which hexes a unit
can reach. Our first attempt agreed with the reference emulator and
both got stuck on the opponent’s turn. Treating negative steps as
signed numbers let the computer finish its moves. The [local Japanese
replay](docs/g122.md) now reaches combat and returns to the map.

Press **Start** on the map to open the save menu. Choose a slot with
**A** and confirm with **X**. The game uses an 8 KiB battery file.
Support is experimental. Movement costs, combat and timing still need
verification on hardware.

### First start in Super Power League 4

The game runs two built-in checks. With a new save, press SNES **A**
(keyboard **X**). Wait for **ALL OK** and
**POWER OFF PLEASE**, then click **Restart**. Press SNES **B** (keyboard
**Z**) at the next prompt. Wait for the same completion message and
click **Restart** again. The game remembers both checks in battery RAM.

## Build and play

You'll need Node.js, Python 3.10+, `patch` and the WASI SDK. From the
repository root, set the path to your SDK and run the following commands.
The [toolchain guide](docs/README.md#build-and-play) also covers separate
`WASI_CC` and `WASI_SYSROOT` paths.

```sh
export WASI_SDK_PATH=/absolute/path/to/wasi-sdk
npm run g124:build
npm run start:isolated
```

Open [your local player](http://127.0.0.1:5197/).
The [GitHub Pages workflow](.github/workflows/pages.yml) builds and tests
the same player on each push to `main` and publishes only `build/site`.

For the technical details, the [original README](docs/README.md) covers
the build options, experiments and benchmarks. The [work plan](docs/work-plan.md)
links to the results from each milestone.

## Sources and licenses

- [LakeSnes](https://github.com/angelo-wf/LakeSnes/tree/9db90b86e46a377609305e298dd92d71cd1d4c8a)
  by angelo_wf and contributors. The unmodified snes directory and
  [MIT license](vendor/lakesnes/LICENSE.txt) are included. The SDL and
  ZIP frontends are omitted.
- The [MIT-licensed](LICENSE) wrapper, browser controls and optional hardware
  paths build on the earlier static recompilation experiments. The interpreter
  does not depend on a lifter, translated regions or a game manifest.
- [ares](https://github.com/ares-emulator/ares/tree/99a40a48677075c4b6b120ef69c656fe48fbed98/ares/component/processor/gsu)
  served as a reference for Super FX, CX4, [S-DD1](docs/g62.md), [SPC7110](docs/g71.md),
  [S-RTC](docs/g78.md), the [DSP-2 board map](docs/g83.md),
  [OBC-1](docs/g90.md) and [ST010](docs/g99.md). The player includes the
  [ares license notice](core/ares.license.txt).
- [Snes9x](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/seta010.cpp)
  provides a separate [test reference](docs/g101.md) for ST010
  calculations, [DSP-4 command streams](docs/g107.md) and [DSP-3 port
  behavior](docs/g117.md). The player
  contains no Snes9x library.
- Local fonts are Space Grotesk and IBM Plex Mono, distributed with their
  [Space Grotesk](web/space-grotesk.license.txt) and
  [IBM Plex Mono](web/ibm-plex-mono.license.txt) licenses.

[G0 verification and current limits](docs/g0.md)
