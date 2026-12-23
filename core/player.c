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
#ifdef BSX_STAGE
#include "bsx.h"
#endif

#ifdef CX4_STEP_PROBE
#include "cx4.h"
// G54 injects one word. G55 fetches it through the cache.
unsigned step_cx4(unsigned op) {
    if (!console || console->cart->type != 8) return 0;
#ifdef CX4_CACHE
    (void)op;
    return cx4_step(console->cart);
#else
    return cx4_execute(console->cart->deviceState, op);
#endif
}
#endif

#ifdef SA1_STEP_PROBE
#include "sa1.h"
// G44 only. Keep the two CPUs independently controllable in test programs.
unsigned step_sa1(void) {
    if (!console || console->cart->type != 7) return 0;
    return sa1_step(console->cart);
}
#endif
#ifdef G12_COMPAT
static uint32_t board;
uint32_t cartridge_board(void) { return board; }
#ifdef GSU_VARIANTS
unsigned cartridge_model(void) {
    return console && console->cart->device ? console->cart->device->model : 0;
}
#endif
#endif
static uint8_t input[0x800000 + 512];
static uint32_t pixels[512 * 480];
static int16_t pcm[960 * 2];
static unsigned fraction;
#ifdef PLAYER_TOOLS
static unsigned battery, lake_size;
#endif

uint8_t *rom_buffer(void) { return input; }
unsigned rom_capacity(void) { return sizeof input; }
#ifdef VIDEO_COMPACT
static uint32_t *compact;
unsigned frame_width(void) { return compact ? 256 : 512; }
unsigned frame_height(void) { return compact ? 240 : 480; }
uint32_t *framebuffer(void) { return compact ? compact : pixels; }

static uint32_t *compact_frame(Ppu *ppu) {
    if (ppu->frameInterlace || ppu->frameOverscan) return NULL;
    VideoField *field = &ppu->fields[!ppu->evenFrame];
    for (unsigned y = 0; y < 224; ++y)
        if (field->wide[y]) return NULL;
    return field->main;
}
#else
uint32_t *framebuffer(void) { return pixels; }
#endif
int16_t *audio_buffer(void) { return pcm; }
uint8_t *wram(void) { return console ? console->ram : NULL; }
int is_pal(void) { return console && console->palTiming; }

static void clear_output(void) {
    fraction = 0;
#ifdef VIDEO_COMPACT
    compact = NULL;
#endif
    memset(pixels, 0, sizeof pixels);
    memset(pcm, 0, sizeof pcm);
}

// Return the mapper number on success. A rejected file leaves the old game intact.
#if ST018_STAGE >= 136
#include "st018.h"
#endif
#if ST011_STAGE >= 126
#include "st011.h"
#if ST018_STAGE >= 136
enum { ST011_INPUT = 17 };
static int load_image(unsigned length, unsigned firmwareMapper) {
#else
enum { ST011_INPUT = 1 };
static int load_image(unsigned length, bool firmware) {
#endif
#else
int load_rom(unsigned length) {
#endif
#ifdef G12_COMPAT
    board = 0;
#endif
    if (length > sizeof input || length < 0x8000) return 0;
    unsigned prefix = length % 0x8000;
    if (prefix != 0 && prefix != 512) return 0;
    Snes *next = snes_init();
    bool accepted = snes_loadRom(next, input + prefix, length - prefix);
#ifdef G12_COMPAT
    board = next->cart->board;
#endif
#if ST011_STAGE >= 126
#if ST018_STAGE >= 136
    unsigned required = next->cart->type == 17 ? 17 : 0;
    if (next->cart->type == 18) required = 18;
    if (required != firmwareMapper) accepted = false;
    if (accepted && required == 18) {
        St018 *d = next->cart->deviceState;
        const uint8_t *parts = input + length;
        memcpy(d->bus.program, parts, ST018_CODE);
        memcpy(d->bus.data, parts + ST018_CODE, ST018_DATA);
        memcpy(d->bus.identity, parts + ST018_CODE + ST018_DATA, 32);
    }
    if (accepted && required == 17) {
#else
    if (accepted && (next->cart->type == 17) != firmware) accepted = false;
    if (accepted && firmware) {
#endif
        St011 *d = next->cart->deviceState;
        const uint8_t *parts = input + length;
        upd_unpack(&d->rom, parts, parts + 49152);
        memcpy(d->identity, parts + 53248, sizeof d->identity);
    }
#endif
    if (!accepted) {
        snes_free(next);
        return 0;
    }
    if (console) snes_free(console);
    console = next;
#ifdef PLAYER_TOOLS
#ifdef G12_COMPAT
    bool backed = ((board >> 8) & 255) == 2;
#ifdef CART_DEVICES
    if (console->cart->device) backed = console->cart->device->battery;
#endif
    battery = backed ? console->cart->ramSize : 0;
#else
    const unsigned headers[] = {0, 0x7fc0, 0xffc0, 0x40ffc0};
    unsigned header = prefix + headers[console->cart->type];
    battery = input[header + 0x16] == 2 ? console->cart->ramSize : 0;
#endif
    lake_size = 0;
#endif
    clear_output();
    return console->cart->type;
}

#if ST011_STAGE >= 126
int load_rom(unsigned length) { return load_image(length, 0); }
#ifdef BSX_STAGE
int load_bsx(unsigned length,unsigned pack,unsigned receiver,unsigned seed) {
    if (length!=BSX_SIZE || (pack && pack!=BSX_SIZE)) return 0;
    Snes *next=snes_init();
    bool accepted=bsx_mount(next,input,length,pack,receiver,seed);
    memset(input,0,length+pack+5+BSX_ID);
    if (!accepted) {
        snes_free(next);
        return 0;
    }
    if (console) snes_free(console);
    console=next;
    board=next->cart->board;
    battery=BSX_SRAM;
    lake_size=0;
    clear_output();
    return 19;
}
static Bsx *inserted_pack(void) {
    if (!console || console->cart->type!=19) return NULL;
    Bsx *d=console->cart->deviceState;
    return d->inserted?d:NULL;
}
uint8_t *bsx_flash(void) {
    Bsx *d=inserted_pack();
    return d?d->flash:NULL;
}
uint8_t *bsx_info(void) {
    Bsx *d=inserted_pack();
    return d?(uint8_t *)&d->info:NULL;
}
#endif

#if ST018_STAGE >= 136
int load_st018(unsigned length, unsigned program, unsigned data) {
    enum { STAGED = ST018_CODE + ST018_DATA + 32 };
    if (length > sizeof input - STAGED) return 0;
    int result = program == ST018_CODE && data == ST018_DATA ? load_image(length, 18) : 0;
    memset(input + length, 0, STAGED);
    return result;
}
#endif

// Probe ABI. The host supplies a verified pair or a generated fixture
// and its SHA-256 identity after the cartridge in the input buffer.
int load_st011(unsigned length, unsigned program, unsigned data) {
    if (length > sizeof input - 53248 - 32) return 0;
    int result = program == 49152 && data == 4096 ? load_image(length, ST011_INPUT) : 0;
    memset(input + length, 0, 53248 + 32);
    return result;
}
#endif

#if SPC7110 >= 73
#include "spc7110.h"
#if SRTC >= 79
#include "srtc.h"
#endif
static uint8_t calendar[16];

static void clock_sync(void) {
    Cart *c = console->cart;
#if SRTC >= 79
    if (c->type == 11) srtc_sync(c);
#endif
    if (c->type == 10 && c->device->model == 4) spc_rtc_sync(c);
}

unsigned rtc_size(void) {
    if (!console) return 0;
#if SRTC >= 81
    if (console->cart->type == 11) return 13;
#endif
    return console->cart->type == 10 && cartridge_model() == 4 ? 16 : 0;
}

uint8_t *rtc_buffer(void) {
    unsigned size = rtc_size();
    if (!size) return NULL;
    clock_sync();
    Cart *c = console->cart;
#if SRTC >= 81
    if (size == 13) memcpy(calendar,((SharpRtc *)c->deviceState)->reg,13);
    else
#endif
    memcpy(calendar,((Spc7110 *)c->deviceState)->rtc.reg,16);
    return calendar;
}

int rtc_load(uint32_t elapsed) {
    unsigned size = rtc_size();
    if (!size) return 0;
    Cart *c = console->cart;
#if SRTC >= 81
    if (size == 13) {
        if (!srtc_digits(calendar)) return 0;
        SharpRtc *r = c->deviceState;
        memcpy(r->reg,calendar,13);
        r->last = console->cycles;
        r->phase = 0;
        srtc_advance(r,elapsed);
        return 1;
    }
#endif
    SpcRtc *r = &((Spc7110 *)c->deviceState)->rtc;
    for (unsigned i=0;i<16;i++) if (calendar[i]>15) return 0;
    spc_rtc_sync(c);
    memcpy(r->reg,calendar,16);
    r->phase = 0;
    spc_rtc_advance(r,elapsed);
    return 1;
}
#endif

void reset(void) {
    if (!console) return;
#if SPC7110 >= 73
    clock_sync();
#endif
    snes_reset(console, true);
    clear_output();
}

// Return the number of interleaved stereo sample pairs at 48 kHz.
static unsigned finish_frame(void) {
#if SPC7110 >= 73
    clock_sync();
#endif
#ifdef VIDEO_COMPACT
    compact = compact_frame(console->ppu);
    if (!compact) snes_setPixels(console, (uint8_t *)pixels);
#else
    snes_setPixels(console, (uint8_t *)pixels);
#endif
#ifndef VIDEO_RGBA
    for (unsigned i = 0; i < 512 * 480; ++i)
        pixels[i] = __builtin_bswap32(pixels[i]) | 0xff000000u;
#endif
    unsigned rate = is_pal() ? 500 : 601;
    fraction += 480000;
    unsigned count = fraction / rate;
    fraction %= rate;
    snes_setSamples(console, pcm, count);
    return count;
}

#ifdef SNES_MOUSE
#if OBC1 >= 95
unsigned scope_supported(void) { return 1; }
#endif
unsigned mouse_ports(void) {
    if (!console) return 0;
    return (console->input1->type == MOUSE_DEVICE) |
           ((console->input2->type == MOUSE_DEVICE) << 1)
#if OBC1 >= 93
           | ((console->input2->type == SCOPE_DEVICE) << 2)
#endif
           ;
}

static void connect_port(Input *port, bool mouse) {
    unsigned type = mouse ? MOUSE_DEVICE : PAD_DEVICE;
    if (port->type == type) return;
    port->type = type;
    port->currentState = port->latchedState = 0;
    port->mouse = (Mouse){0};
#if OBC1 >= 93
    port->scope = (Scope){0};
    port->snes->clockEvent = 0;
#endif
}

#if OBC1 >= 93
static void connect_scope(Input *p) {
    if (p->type == SCOPE_DEVICE) return;
    connect_port(p,false);
    p->type=SCOPE_DEVICE;
    p->currentState=0;
    p->latchedState=0xffff;
    p->scope=(Scope){.held=GUN_MISS};
}
#endif

void connect_mice(unsigned mask) {
    if (!console) return;
    connect_port(console->input1, mask & 1);
#if OBC1 >= 93
    if (mask & 4) { connect_scope(console->input2); return; }
#endif
    connect_port(console->input2, mask & 2);
}

// Bit 31 identifies relative input. Bits 2..15 and 16..29 carry X and Y.
static void sample_port(Input *port, unsigned word) {
    connect_port(port, word >> 31);
    if (port->type == MOUSE_DEVICE) {
        port->currentState = word & 3;
        port->mouse.dx = mouse_accumulate(port->mouse.dx, word >> 2);
        port->mouse.dy = mouse_accumulate(port->mouse.dy, word >> 16);
    } else port->currentState = word & 0xfff;
}
#endif

unsigned run_frame(unsigned pad1, unsigned pad2) {
    if (!console) return 0;
#ifdef SNES_MOUSE
    sample_port(console->input1, pad1);
#if OBC1 >= 93
    if ((pad2 >> 24) == 0x40) {
        connect_scope(console->input2);
#if OBC1 >= 96
        // run_frame starts at VBlank. Keep the report for the just
        // completed scan intact until the next display field begins.
        if (console->inVblank) console->input2->scope.next=pad2;
        else
#endif
        scope_sample(&console->input2->scope,pad2);
        console->clockEvent=0;
    } else
#endif
    sample_port(console->input2, pad2);
#else
    console->input1->currentState = pad1 & 0xfff;
    console->input2->currentState = pad2 & 0xfff;
#endif
    snes_runFrame(console);
    return finish_frame();
}

#ifdef DIRECT_POINTING
#include "pointing.h"

// A negative sample count signals a missed trigger. The player can undo
// a speculative click without ever submitting its audio or video.
int run_point_frame(unsigned pad1, unsigned pad2, unsigned pc, unsigned dp,
                    unsigned guard, unsigned equals, bool move,
                    unsigned xa, unsigned xb, unsigned xf, unsigned x, unsigned xl, int xs,
                    unsigned ya, unsigned yb, unsigned yf, unsigned y, unsigned yl, int ys) {
    if (!console) return 0;
#ifdef SNES_MOUSE
    if (mouse_ports()) return -(int)run_frame(pad1, pad2);
#endif
    Point point = {pc, dp, guard, equals, {xa, xb, xf, x, xl, xs},
                   {ya, yb, yf, y, yl, ys}, move, false};
    console->input1->currentState = pad1 & 0xfff;
    console->input2->currentState = pad2 & 0xfff;
    snes_runPointFrame(console, &point);
    int count = finish_frame();
    return point.applied ? count : -count;
}
#endif

#ifdef PLAYER_TOOLS
#include "playback.h"
#endif
