// One interpreter instance per Wasm module. Only the input buffer accepts ROM data.
#include "snes.h"
#include <string.h>

// The browser has no WASI console. Suppress LakeSnes diagnostic prints.
#ifdef __wasm__
int printf(const char *format, ...) {
    (void)format;
    return 0;
}
#endif

static Snes *console;
static uint8_t input[0x800000 + 512];
static uint32_t pixels[512 * 480];
static int16_t pcm[960 * 2];
static unsigned fraction;

uint8_t *rom_buffer(void) { return input; }
unsigned rom_capacity(void) { return sizeof input; }
uint32_t *framebuffer(void) { return pixels; }
int16_t *audio_buffer(void) { return pcm; }
uint8_t *wram(void) { return console ? console->ram : NULL; }
int is_pal(void) { return console && console->palTiming; }

static void clear_output(void) {
    fraction = 0;
    memset(pixels, 0, sizeof pixels);
    memset(pcm, 0, sizeof pcm);
}

// Return the mapper number on success. A rejected file leaves the old game intact.
int load_rom(unsigned length) {
    if (length > sizeof input || length < 0x8000) return 0;
    unsigned prefix = length % 0x8000;
    if (prefix != 0 && prefix != 512) return 0;
    Snes *next = snes_init();
    if (!snes_loadRom(next, input + prefix, length - prefix)) {
        snes_free(next);
        return 0;
    }
    if (console) snes_free(console);
    console = next;
    clear_output();
    return console->cart->type;
}

void reset(void) {
    if (!console) return;
    snes_reset(console, true);
    clear_output();
}

// Return the number of interleaved stereo sample pairs at 48 kHz.
unsigned run_frame(unsigned pad1, unsigned pad2) {
    if (!console) return 0;
    console->input1->currentState = pad1 & 0xfff;
    console->input2->currentState = pad2 & 0xfff;
    snes_runFrame(console);
    snes_setPixels(console, (uint8_t *)pixels);
    for (unsigned i = 0; i < 512 * 480; ++i)
        pixels[i] = __builtin_bswap32(pixels[i]) | 0xff000000u;
    unsigned rate = is_pal() ? 500 : 601;
    fraction += 480000;
    unsigned count = fraction / rate;
    fraction %= rate;
    snes_setSamples(console, pcm, count);
    return count;
}
