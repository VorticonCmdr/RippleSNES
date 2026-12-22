// Run the same bus operations on two separately compiled LakeSnes cores.
// The test includes snes.c to exercise frame stepping and private APU sync.
#include <assert.h>
#include "snes.c"

static void record(unsigned value) {
    fwrite(&value, sizeof value, 1, stdout);
}

enum Wake { H, V, HV, NMI, SHORT_LINE, LONG_LINE, SIMULTANEOUS, REPROGRAM };

static void wake(Snes *s, enum Wake mode, int target, int offset) {
    snes_reset(s, true);
    Cpu *cpu = s->cpu;
    cpu->resetWanted = false;
    cpu->waiting = true;
    cpu->i = offset & 1;
    bool blank = mode == NMI || mode == SIMULTANEOUS;
    s->palTiming = mode == LONG_LINE;
    s->vPos = blank ? 224 : mode == SHORT_LINE ? 240 : mode == LONG_LINE ? 311 : 0;
    s->hPos = offset * 2;
    s->ppu->evenFrame = false;
    s->ppu->frameInterlace = mode == LONG_LINE;
    s->autoJoyTimer = 4224;
    s->nmiEnabled = blank;
    s->hIrqEnabled = mode == H || mode == HV;
    s->vIrqEnabled = mode != H && mode != NMI && mode != REPROGRAM;
    s->vTimer = mode == LONG_LINE ? 0 : s->vPos + 1;
    s->hTimer = target;
    if (mode == REPROGRAM) {
        // Establish a horizon with IRQ disabled and then shorten it.
        snes_runCycles(s, 64);
        snes_writeReg(s, 0x4200, 0x11);
        snes_writeReg(s, 0x4207, 45);
        snes_writeReg(s, 0x4208, 0);
    }
    if (offset >= 2) {
        dma_write(s->dma, 0, 0);
        dma_write(s->dma, 1, 0x40);
        dma_write(s->dma, 4, 0x7e);
        dma_write(s->dma, 5, 3);
        dma_write(s->dma, 6, 0);
        dma_startDma(s->dma, 1, false);
    }
    // Record assertion and CPU wake separately, including masked IRQs.
    bool asserted = false;
    while (cpu->waiting) {
#ifdef BATCH_WAI
        snes_frameStep(s);
#else
        cpu_runOpcode(cpu);
#endif
        assert(s->cycles < 5000);
        if (!asserted && (cpu->irqWanted || cpu->nmiWanted)) {
            record(s->cycles);
            asserted = true;
        }
    }
    assert(asserted);
    assert(cpu->nmiWanted == blank && cpu->irqWanted == (mode != NMI));
    assert(cpu->intWanted == (blank || !cpu->i));
    record(s->cycles);
    record(s->hPos);
    record(s->vPos);
    record(s->autoJoyTimer);
    record(cpu->intWanted);
    record(cpu->irqWanted);
    record(cpu->nmiWanted);
    record(s->apu->cycles);
    fwrite(&s->apuCatchupCycles, sizeof(double), 1, stdout);
}

static void save_restore(Apu *apu) {
    StateHandler *save = sh_init(true, NULL, 0);
    apu_handleState(apu, save);
    fwrite(save->data, 1, save->offset, stdout);
    StateHandler *load = sh_init(false, save->data, save->offset);
    memset(apu->timer, 0, sizeof apu->timer);
    apu->cycles = 0;
    apu_handleState(apu, load);
    assert(save->offset == load->offset);
    sh_free(load);
    sh_free(save);
}

static void ports(Snes *s) {
    snes_reset(s, true);
    Apu *apu = s->apu;
    // Start at a common edge and cross the uint32_t wrap.
    apu->cycles = UINT32_MAX - 65535;
    apu_write(apu, 0xf1, 7);
    apu_write(apu, 0xfb, 1);
    apu_write(apu, 0xfc, 2);
    for (unsigned i = 0; i < 131072; ++i) {
        unsigned port = i % 4;
        if (i == 32768) {
            assert(apu->timer[0].counter == 1); // target 0
            assert(apu->timer[1].counter == 0); // four-bit wrap
        }
        if (i >= 32768 && i % 257 == 0) {
            apu_spcWrite(apu, 0xf1, i & 0x37);
        } else if (i >= 32768 && i % 131 == 0) {
            apu_spcWrite(apu, 0xfa + i % 3, i >> 4);
        } else if (i >= 32768 && i % 5 == 0) {
            unsigned reg = 0xfd + i % 3;
            record(apu_spcRead(apu, reg));
            assert(apu_read(apu, reg) == 0);
        } else if (i % 7 == 0) {
            snes_writeBBus(s, 0x40 + port, i >> 3);
            record(apu_spcRead(apu, 0xf4 + port));
        } else if (i % 11 == 0) {
            apu_spcWrite(apu, 0xf4 + port, i >> 5);
            record(snes_readBBus(s, 0x40 + port));
        } else {
            apu_spcIdle(apu, false);
        }
        if (i % 4093 == 0) save_restore(apu);
        record(apu->dsp->sampleOffset);
        for (int t = 0; t < 3; t++) {
            Timer *timer = &apu->timer[t];
            record(timer->counter | timer->divider << 8);
        }
    }
    assert(apu->cycles == 65536);
    save_restore(apu);
}

static void shared_ram(Apu *apu) {
    apu_reset(apu);
    Dsp *d = apu->dsp;
    d->echoWrites = true;
    d->echoBufferAdr = 0x4000;
    apu->ram[0x4000] = 0x70;
    // The sample at cycle zero sees old RAM and writes before the SPC read.
    uint8_t sample = apu_spcRead(apu, 0x4000);
    assert(sample == 0);
    assert(d->firBufferL[d->firBufferIndex] == 0x38);
    for (int i = 1; i < 32; ++i) apu_spcIdle(apu, false);
    apu_spcWrite(apu, 0x4000, 0x56);
    assert(apu->ram[0x4000] == 0x56 && d->sampleOffset == 2);
    assert(d->firBufferL[d->firBufferIndex] == 0);
}

static void voices(Apu *apu) {
    apu_reset(apu);
    Dsp *d = apu->dsp;
    d->reset = d->mute = false;
    d->echoWrites = true;
    d->echoBufferAdr = 0xfffe;
    d->echoDelay = 512;
    d->masterVolumeL = d->echoVolumeR = 127;
    d->masterVolumeR = d->echoVolumeL = d->feedbackVolume = -128;
    for (unsigned i = 0; i < 65536; i++) apu->ram[i] = i * 73 + (i >> 7);
    for (unsigned i = 0; i < 4096; ++i) {
        for (int ch = 0; ch < 8; ++ch) {
            DspChannel *v = &d->channel[ch];
            d->firValues[ch] = (i + ch) & 1 ? 127 : -128;
            v->pitchModulation = ch & 1;
            v->pitch = i * 37 & 0x3fff;
            v->pitchCounter = 0x4000 | ((i + ch) & 0x3ff) << 4;
            v->gain = (i + ch) % 9 ? 2047 : 0;
            v->volumeL = ch & 2 ? -128 : 127;
            v->volumeR = ch & 1 ? 127 : -128;
            v->echoEnable = ch & 4;
            v->decodeOffset = ch == 0 ? 0xfffe : 0x3000 + 16 * ch;
            v->blockOffset = 1;
            apu->ram[v->decodeOffset] = ((i >> 4) + ch * 17) & 0xff;
        }
        dsp_cycle(d);
        record(d->sampleOutL);
        record(d->sampleOutR);
        for (int ch = 0; ch < 8; ++ch) {
            record(d->channel[ch].sampleOut);
            fwrite(d->channel[ch].decodeBuffer, sizeof(int16_t), 12, stdout);
        }
    }
    save_restore(apu);
}

// One-cycle stopped SPC lets us observe the integer catch-up directly.
// Use nominal frame intervals for the arithmetic test, independent of
// line length quirks, VBlank and opcode overshoot in the frame test.
static void drift(Snes *s, bool pal) {
    snes_reset(s, true);
    s->palTiming = pal;
    s->apu->spc->resetWanted = false;
    s->apu->spc->stopped = true;
    s->cpu->resetWanted = false;
    s->cpu->waiting = true;
    for (int i = 0; i < 600; i++) {
        snes_runFrame(s);
        record(s->cycles);
        record(s->apu->cycles);
        record(s->apu->dsp->sampleOffset);
        fwrite(&s->apuCatchupCycles, sizeof(double), 1, stdout);
    }
    unsigned rate = pal ? 50 : 60, span = 1364 * (pal ? 312 : 262);
    double step = (pal ? apuCyclesPerMasterPal : apuCyclesPerMaster) * 2.0;
    double phase = 0;
    unsigned first = 0, differences = 0, actual = 0;
    for (unsigned i = 1; i <= 120 * rate; ++i) {
        for (unsigned j = 0; j < span; j += 2) phase += step;
        unsigned request = (unsigned)phase;
        actual += request;
        phase -= request;
        unsigned exact = (uint64_t)i * 32040 * 32 / rate;
        if (exact != actual) {
            if (!first) first = i;
            differences++;
            assert(exact == actual + 1);
        }
    }
    fprintf(stderr, "%s nominal: first differing frame %u, %u/%u differences, "
            "final error %.9f SPC cycles\n", pal ? "PAL" : "NTSC", first, differences,
            120 * rate, actual + phase - 120 * 32040 * 32);
}

int main(void) {
    Snes *s = snes_init();
    for (int mode = H; mode <= REPROGRAM; ++mode)
        for (int offset = 0; offset < 4; ++offset)
            for (int h = 0; h <= (mode == H || mode == HV ? 340 : 0); ++h)
                wake(s, mode, h, offset);
    ports(s);
    shared_ram(s->apu);
    voices(s->apu);
    drift(s, false);
    drift(s, true);
    snes_free(s);
    return fflush(stdout) || ferror(stdout);
}
