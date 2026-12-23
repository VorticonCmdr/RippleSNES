# F1 ROC II · USA revision 0 retail follow-up

The local 1 MiB FastROM cartridge matches [G99](g99.md). From a cold
start, the [route](../checks/roc-input.js) creates a Group C profile,
selects Moon City, drives a qualifying lap and advances to the final.
The displayed qualifying best was 1:04.51. The starting grid showed
26th. At frame 12,000 the player was 10th and by 12,600 back in 25th.
This covers overtaking, not a finished championship. Japan remains
untested.

The test derives ordinary B and D-pad inputs from three horizontal
samples of road color in an untimed G103 pass. Every subsequent run
gets the same masks from reset. No game-specific code runs in the
player. The [12,600-frame comparison](../checks/roc-play.js) matched
G103 SIMD and G105 scalar on WRAM, shared RAM, video, PCM and sample
counts every frame. All eight ST010 commands occurred. Reopening the
4 KiB profile from frame 1,100 reproduced the occupied selection screen
on a fresh G105 SIMD instance. Empty RAM gave a different screen.

## Reference differences

The [G103 reference](g103.md) does not stay in sync on this route.

| Observation | First differing frame |
| --- | ---: |
| PCM count at different output rates | 1 |
| WRAM, first byte at offset $0FE4 | 3 |
| Shared RAM excluding the opcode shadow | 181 |
| Picture, two differing pixels | 271 |
| Command traffic | 1,912 |

Snes9x produced two video callbacks on four runs of the frontend loop.
The test records the callback count and excludes those ambiguous
pictures. The reference never issued $05 on this route. The WRAM and
picture differences predate the first ST010 request. Their cause is
unresolved. Do not infer frame accuracy or matching opponent behavior.

Use the pinned G31 checkout and a local USA cartridge. Only digests,
input logic and aggregate results belong in Git.

```sh
npm run g103:build
npm run g103:reference
node checks/roc-play.js /path/to/usa.smc
```
