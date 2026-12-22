# G11 Verification and cost

The [G11 player](g11.md) enables a short rewind history during normal
play and leaves one-frame run-ahead off by default. On the synthetic
video workload, history added 0.023 ms per frame on average. Prediction
added another 1.811 ms. The state after every measured block was identical
across the three paths.

## Committed frame cost

| SIMD path | Mean ms/frame | p95 block ms/frame |
| --- | ---: | ---: |
| Core alone | 0.694 | 0.707 |
| Playback with rewind history | 0.717 | 0.737 |
| History and one-frame run-ahead | 2.528 | 2.556 |

The [benchmark](../lab/playback.js) used Node v25.6.1 on Apple M1 Max
with the generated `videoSwitch` cartridge, matching input pairs and
600 warmup frames per instance. It rotated the order for nine matched
100-frame blocks. The nearest-rank p95 is the slowest of the nine block
means. Timings exclude storage, audio delivery, drawing and the comparison
of complete serialized console states after each block. History took
longer than the bare core in all nine blocks. Prediction took longer
than history in all nine. [Raw timings and module hash](g11-data/playback.json)
are included. The test measures computation only. Actual input latency
with prediction and the cost in other games remain unmeasured.

Both builds use the G10 batch configuration plus `PLAYER_TOOLS`.
The vendor snapshot is unchanged. The G11 scalar module is 131,787 bytes
(33,294 Brotli). SIMD is 134,595 bytes (34,339 Brotli). One snapshot
occupies 1,285,070 bytes plus cartridge RAM. Retaining 16 takes 19.6 to
27.6 MiB of payload, excluding temporary copies and JavaScript overhead.

## Browser checks

The [browser suite](../checks/playback-browser.js) ran on three engines
on the same Mac. Each cell gives measured NTSC emulation fps at half
speed and double speed. Each rate covers a 1.1 second interval after
300 ms of settling. Turbo can produce multiple emulated frames between
paints. These numbers do not measure display refresh rate.

| Engine | Isolated worker, poll | Main thread, touch viewport | Ordinary worker, late |
| --- | ---: | ---: | ---: |
| Chrome | 30.0 / 119.8 | 30.0 / 119.9 | 30.0 / 119.0 |
| Firefox | 30.0 / 120.0 | 29.1 / 120.0 | 30.0 / 120.0 |
| WebKit | 30.0 / 118.1 | 30.0 / 119.9 | 29.9 / 120.0 |

All nine cases passed. A generated cartridge wrote a byte to SRAM
on player input. The test exported 8 KiB, saved a state, stepped,
rewound and reloaded with a copier header. It verified the battery
byte for byte, rejected a short import, cancelled a valid import and
then confirmed a replacement. Restoring the slot recovered the original
battery and exact frame number. It also enabled prediction, recorded
from power-on, held a key through two paused steps and replayed the
recording to its exact end. Reopening the cartridge recovered the
ordinary battery after recording and playback.

The [core checks](../checks/playback.js) compare scalar saves with a
fresh SIMD instance, including full and compact pictures, echo, DSP
samples, fractional NTSC counts, PAL, DMA, controllers and WRAM.
They check malformed states, replay rejection, volatile versus battery
RAM, branch changes after rewind and speculative writes to SRAM.
The regular suite passed for both Wasm modules. Chrome also exercised
worker and canvas fallback, the scalar loader, navigation, hot switching,
both controller layouts, PAL and NTSC. These are regression checks with
generated programs. Physical mobile devices, long recording sessions,
storage eviction and hardware accuracy remain outside this coverage.
