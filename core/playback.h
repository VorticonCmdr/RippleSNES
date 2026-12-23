#if ST018_STAGE >= 140
#include "st018.h"
#endif
#if ST011_STAGE >= 130
#include "st011.h"
#endif
#if DSP3_STAGE >= 123
#include "dsp3.h"
#endif
#if DSP4_STAGE >= 113
#include "dsp4.h"
#endif
#if ST010 >= 104
#include "st010.h"
#endif
#if DSP2 >= 88
#include "dsp2.h"
#endif
#ifdef SDD1_PLAYER
#include "sdd1.h"
#endif
#ifdef CX4_PLAYER
#include "cx4.h"
#endif
#ifdef SA1_PLAYER
#include "sa1.h"
#endif
#ifdef DSP1_SYNC_ROW
#include "dsp1.h"
#endif

// G11 uses the compact renderer. The staging buffer is free between ROM
// loads because LakeSnes owns a separate cartridge copy.
unsigned battery_size(void) { return battery; }
uint8_t *battery_buffer(void) { return battery ? console->cart->ram : NULL; }

void power_on(void) {
    if (!console) return;
#if SPC7110 >= 73
    if (rtc_size() == 16) ((Spc7110 *)console->cart->deviceState)->rtc.initialized = 0;
#if SRTC >= 79
    if (console->cart->type == 11) ((SharpRtc *)console->cart->deviceState)->initialized = 0;
#endif
#endif
#if ST018_STAGE >= 140
    if (console->cart->type == 18) {
        St018 *d = console->cart->deviceState;
        memset(d->bus.ram,0,ST018_RAM);
    }
#endif
#ifdef BSX_STAGE
    if (console->cart->type==19) {
        Bsx *d=console->cart->deviceState;
        memset(d->psram,0,BSX_PSRAM);
        reset();
        return;
    }
#endif
    if (console->cart->ram) memset(console->cart->ram, 0, console->cart->ramSize);
    reset();
}

// The LakeSnes state covers hardware and cart RAM. Append the host sample phase,
// DSP history and both fields (including the other interlace field).
// Serialize no host pointers, derived caches or struct padding.
static unsigned extra_state(uint8_t *dst, bool loading) {
    unsigned size = 0;
    Dsp *dsp = console->apu->dsp;
#define FIELD(value) do { \
    if (dst) { \
        if (loading) memcpy(&(value), dst + size, sizeof(value)); \
        else memcpy(dst + size, &(value), sizeof(value)); \
    } \
    size += sizeof(value); \
} while (0)
    FIELD(fraction);
    FIELD(dsp->sampleOffset);
    FIELD(dsp->sampleBuffer);
    FIELD(pcm);
    for (unsigned i = 0; i < 2; ++i) {
        VideoField *field = &console->ppu->fields[i];
        FIELD(field->main);
        FIELD(field->tail);
        FIELD(field->sub);
        FIELD(field->wide);
    }
#undef FIELD
    return size;
}

static unsigned base_size(void) {
    if (!console) return 0;
#ifdef BULK_SNAPSHOTS
    if (!lake_size) lake_size = snes_writeState(console, NULL, sizeof input);
    if (!lake_size) return 0;
#else
    if (!lake_size) lake_size = snes_saveState(console, NULL);
#endif
    return lake_size + extra_state(NULL, false);
}

#ifdef SNES_MOUSE
// Retain the exact version 3 pad-only layout. Insert a tagged block
// before the sample phase so truncation cannot mimic a pad save. LakeSnes
// serializes device type, buttons and latch level in the base state.
enum { MOUSE_BLOCK = 24 };
#if OBC1 >= 97
#include "scope_state.h"
#endif
static void mouse_record(Mouse *m, uint8_t *p, bool loading) {
    if (loading) {
        memcpy(&m->report, p, 4);
        memcpy(&m->dx, p + 4, 2);
        memcpy(&m->dy, p + 6, 2);
        m->speed = p[8];
        m->signs = p[9];
    } else {
        memcpy(p, &m->report, 4);
        memcpy(p + 4, &m->dx, 2);
        memcpy(p + 6, &m->dy, 2);
        p[8] = m->speed;
        p[9] = m->signs;
    }
}

int valid_state_size(unsigned length) {
    unsigned base = base_size();
    return base && (length == base || length == base + MOUSE_BLOCK);
}
#endif

unsigned state_size(void) {
    unsigned base = base_size();
#ifdef SNES_MOUSE
    if (base && mouse_ports()) return base + MOUSE_BLOCK;
#endif
    return base;
}

unsigned save_state(void) {
    unsigned size = state_size();
    if (!size || size > sizeof input) return 0;
#ifdef BULK_SNAPSHOTS
    if (snes_writeState(console, input, lake_size) != lake_size) return 0;
#else
    if (snes_saveState(console, input) != lake_size) return 0;
#endif
    uint8_t *extra = input + lake_size;
#ifdef SNES_MOUSE
    if (mouse_ports()) {
        memcpy(extra, "MSE1", 4);
        mouse_record(&console->input1->mouse, extra + 4, false);
#if OBC1 >= 97
        if (mouse_ports() & 4) {
            memcpy(extra, "SCP1", 4);
            scope_save(&console->input2->scope, extra + 14);
        } else
#endif
        mouse_record(&console->input2->mouse, extra + 14, false);
        extra += MOUSE_BLOCK;
    }
#endif
    extra_state(extra, false);
    return size;
}

static bool restore(unsigned length) {
    unsigned base = base_size();
    if (!base) return false;
    uint8_t *extra = input + lake_size;
#ifdef SNES_MOUSE
    bool extended = length != base;
#if OBC1 >= 97
    Scope gun={0};
    if ((extended && length!=base+MOUSE_BLOCK) || !controller_state(&gun,extra,extended)) return false;
    if (console->cart->type==13) {
        uint64_t event;
        memcpy(&event,input+lake_size-9,8);
        if (event!=UINT64_MAX || input[lake_size-1]) return false;
    }
    if (extended) extra+=MOUSE_BLOCK;
#else
    if (extended) {
        if (length != base + MOUSE_BLOCK || memcmp(extra, "MSE1", 4) ||
            extra[12] > 2 || extra[13] > 3 || extra[22] > 2 || extra[23] > 3) return false;
        extra += MOUSE_BLOCK;
    }
#endif
#else
    if (length != base) return false;
#endif
    unsigned phase;
    memcpy(&phase, extra, sizeof phase);
    if (phase >= (is_pal() ? 500 : 601)) return false;
#ifdef DSP1_SYNC_ROW
    if (console->cart->type == 6 && !dsp1_valid_state(input, lake_size)) return false;
#endif
#ifdef SA1_PLAYER
    if (console->cart->type == 7 && !sa1_valid_state(input, lake_size, is_pal())) return false;
#endif
#ifdef CX4_PLAYER
    if (console->cart->type == 8 && !cx4_valid_state(input, lake_size)) return false;
#endif
#ifdef SDD1_PLAYER
    if (console->cart->type == 9 && !sdd1_valid_state(input, lake_size)) return false;
#endif
#if SPC7110 >= 75
    if (console->cart->type == 10 && !spc_valid_state(input,lake_size,console->cart)) return false;
#endif
#if SRTC >= 81
    if (console->cart->type == 11 && !srtc_valid_state(input,lake_size,is_pal())) return false;
#endif
#if DSP2 >= 88
    if (console->cart->type == 12 && !dsp2_valid_state(input,lake_size)) return false;
#endif
#if ST010 >= 104
    if (console->cart->type == 14 && !st010_valid_state(input,lake_size)) return false;
#endif
#if DSP4_STAGE >= 113
    if (console->cart->type == 15 && !dsp4_valid_state(input,lake_size)) return false;
#endif
#if DSP3_STAGE >= 123
    if (console->cart->type == 16 && !dsp3_valid_state(input,lake_size)) return false;
#endif
#if ST011_STAGE >= 130
    if (console->cart->type == 17 && !st011_valid_state(input,lake_size,console->cart)) return false;
#endif
#if ST018_STAGE >= 140
    if (console->cart->type == 18 && !st018_valid_state(input,lake_size,console->cart)) return false;
#endif
#ifdef BSX_STAGE
    if (console->cart->type==19 && !bsx_valid_state(input,lake_size,console->cart)) return false;
#endif
    if (!snes_loadState(console, input, lake_size)) return false;
    extra_state(extra, true);
#ifdef SNES_MOUSE
    if (extended) {
        mouse_record(&console->input1->mouse, input + lake_size + 4, true);
#if OBC1 >= 97
        if (mouse_ports() & 4) console->input2->mouse=(Mouse){0};
        else
#endif
        mouse_record(&console->input2->mouse, input + lake_size + 14, true);
    } else {
        console->input1->mouse = console->input2->mouse = (Mouse){0};
        connect_mice(0);
    }
#if OBC1 >= 97
    console->input2->scope=gun;
#endif
#endif
    return true;
}

int load_state(unsigned length) {
    if (!restore(length)) return 0;
    compact = compact_frame(console->ppu);
    if (!compact) snes_setPixels(console, (uint8_t *)pixels);
    return 1;
}

// Prediction owns only the displayed image. Roll back even the host PCM
// before returning to the real audio, input, history and save pipelines.
int ahead_frame(unsigned p1, unsigned p2) {
    unsigned size = save_state();
    if (!size) return 0;
#ifdef SNES_MOUSE
    // Predict held buttons, never submit the same displacement twice.
    if (p1 >> 31) p1 &= 0x80000003u;
    if (p2 >> 31) p2 &= 0x80000003u;
#endif
    run_frame(p1, p2);
    if (compact) {
        memcpy(pixels, compact, 256 * 240 * sizeof *pixels);
        compact = pixels;
    }
    return restore(size);
}
