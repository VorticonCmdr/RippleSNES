// G11 uses the compact renderer. The staging buffer is free between ROM
// loads because LakeSnes owns a separate cartridge copy.
unsigned battery_size(void) { return battery; }
uint8_t *battery_buffer(void) { return battery ? console->cart->ram : NULL; }

void power_on(void) {
    if (!console) return;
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

unsigned state_size(void) {
    if (!console) return 0;
#ifdef BULK_SNAPSHOTS
    if (!lake_size) lake_size = snes_writeState(console, NULL, sizeof input);
    if (!lake_size) return 0;
#else
    if (!lake_size) lake_size = snes_saveState(console, NULL);
#endif
    return lake_size + extra_state(NULL, false);
}

unsigned save_state(void) {
    unsigned size = state_size();
    if (!size || size > sizeof input) return 0;
#ifdef BULK_SNAPSHOTS
    if (snes_writeState(console, input, lake_size) != lake_size) return 0;
#else
    if (snes_saveState(console, input) != lake_size) return 0;
#endif
    extra_state(input + lake_size, false);
    return size;
}

static bool restore(unsigned length) {
    if (!length || length != state_size()) return false;
    unsigned phase;
    memcpy(&phase, input + lake_size, sizeof phase);
    if (phase >= (is_pal() ? 500 : 601)) return false;
    if (!snes_loadState(console, input, lake_size)) return false;
    extra_state(input + lake_size, true);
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
    run_frame(p1, p2);
    if (compact) {
        memcpy(pixels, compact, 256 * 240 * sizeof *pixels);
        compact = pixels;
    }
    return restore(size);
}
