// Test-only adapter for an external ares checkout. No reference code is
// linked into RippleSNES. See docs/g28.md for the revision and scope.
extern "C" {
#include "gsu.h"
}
#include <nall/nall.hpp>
using namespace nall;
using n4 = Natural<4>;
using n8 = Natural<8>;
using n16 = Natural<16>;
using n24 = Natural<24>;
using n32 = Natural<32>;
using i8 = Integer<8>;
using i16 = Integer<16>;
#include "gsu.hpp"

namespace ares {
#include "instruction.cpp"
#include "instructions.cpp"

// Run the reference fetch/cache and instruction code with both grants
// enabled and a zero-latency backing store. No console scheduler required.
struct SuperFX : GSU {
    struct Memory {
        uint8_t *bytes;
        n8 read(unsigned a) { return bytes[a]; }
        void write(unsigned a, n8 v) { bytes[a] = v; }
    } rom, ram;
    unsigned romMask, ramMask;
    bool irq = false;
    struct { bool synchronizing() { abort(); } } scheduler;
    struct CPU {
        bool &line;
        void irq(int value) { line = value; }
    } cpu{irq};
    void synchronize(CPU&) { abort(); }
    unsigned ticks = 0;
    void step(u32 n) override { ticks += n; }
    void stop() override;
    void plot(n8, n8) override;
    n8 rpix(n8, n8) override;
    n8 color(n8) override;
    void flushPixelCache(PixelCache&);
    void syncROMBuffer() override {}
    void syncRAMBuffer() override {}
    n8 readROMBuffer() override { return regs.romdr; }
    n8 readRAMBuffer(n16 a) override { return ram.read(a & ramMask); }
    void writeRAMBuffer(n16 a, n8 v) override { ram.write(a & ramMask, v); }
    n8 read(n24, n8 = 0) override;
    void write(n24, n8) override;
    void flushCache() override;
    n8 readCache(n16);
    void writeCache(n16, n8);
    n8 readOpcode(n16);
    n8 peekpipe();
    n8 pipe() override;
};
#include "memory.cpp"
#include "core.cpp"
}

static unsigned elapsed;
extern "C" unsigned reference_ticks() { return elapsed; }

// Translate one input and output explicitly so no compiler layout,
// bit-field packing or reference Register assignment affects the test.
extern "C" bool reference(Gsu *g, uint8_t *rom, uint8_t *ram) {
    ares::SuperFX fx{};
    fx.rom.bytes = rom;
    fx.ram.bytes = ram;
    fx.romMask = 0xfffff;
    fx.ramMask = 0x7fff;
    auto& r = fx.regs;
    for (int i = 0; i < 16; ++i) r.r[i].data = g->r[i];
    for (int i = 0; i < 512; ++i) fx.cache.buffer[i] = g->cache[i];
    for (int i = 0; i < 32; ++i) fx.cache.valid[i] = (g->valid >> i) & 1;
    r.sfr = g->sfr;
    r.scmr = g->scmr;
    r.cfgr = g->cfgr;
    r.clsr = g->clsr;
    r.pipeline = g->pipeline;
    r.sreg = g->src;
    r.dreg = g->dst;
    r.cbr = g->cbr;
    r.pbr = g->pbr;
    r.ramaddr = g->ramaddr;
    r.rambr = g->rambr;
    r.rombr = g->rombr;
    r.romdr = g->romData;
    r.por = g->por;
    r.colr = g->colr;

    fx.instruction(fx.peekpipe());
    elapsed = fx.ticks;
    if (!r.r[15].modified) ++r.r[15];
    if (r.r[14].modified) r.romdr = fx.read((r.rombr << 16) | r.r[14]);

    for (int i = 0; i < 16; ++i) g->r[i] = r.r[i];
    for (int i = 0; i < 512; ++i) g->cache[i] = fx.cache.buffer[i];
    g->valid = 0;
    for (int i = 0; i < 32; ++i) g->valid |= unsigned(fx.cache.valid[i]) << i;
    g->sfr = r.sfr;
    g->pipeline = r.pipeline;
    g->src = r.sreg;
    g->dst = r.dreg;
    g->cbr = r.cbr;
    g->pbr = r.pbr;
    g->ramaddr = r.ramaddr;
    g->rambr = r.rambr;
    g->rombr = r.rombr;
    g->romData = r.romdr;
    g->por = r.por;
    g->colr = r.colr;
    return fx.irq;
}

#ifdef GSU_PIXELS
// Run a complete cached program so that the reference keeps both pixel
// buffers between instructions. Only the last RPIX and final RAM are read.
extern "C" uint8_t reference_pixels(Gsu *g, uint8_t *ram) {
    ares::SuperFX fx{};
    fx.ram.bytes = ram;
    fx.ramMask = 0x7fff;
    auto& r = fx.regs;
    r.scmr = g->scmr;
    r.scbr = g->scbr;
    r.pipeline = 1;
    for (int i = 0; i < 512; ++i) fx.cache.buffer[i] = g->cache[i];
    for (int i = 0; i < 32; ++i) fx.cache.valid[i] = (g->valid >> i) & 1;
    for (int i = 0; i < 512 && !fx.irq; ++i) {
        fx.instruction(fx.peekpipe());
        ++r.r[15];
    }
    if (!fx.irq) abort();
    return r.r[3];
}
#endif
