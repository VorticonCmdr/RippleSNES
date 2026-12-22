// G44. Observe every read, write and idle without adding trace code to Wasm.
#include "sa1.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>

static CpuReadHandler read_bus;
static CpuWriteHandler write_bus;
static CpuIdleHandler idle_bus;
static uint32_t events[16];
static unsigned count;
enum { IDLE = 0x1000000, WAIT, WRITE = 0x2000000 };

static void record(unsigned event) {
    assert(count < sizeof events / sizeof *events);
    events[count++] = event;
}
static uint8_t read_trace(void *mem, uint32_t a) {
    record(a);
    return read_bus(mem, a);
}
static void write_trace(void *mem, uint32_t a, uint8_t v) {
    record(WRITE | a);
    write_bus(mem, a, v);
}
static void idle_trace(void *mem, bool wait) {
    record(wait ? WAIT : IDLE);
    idle_bus(mem, wait);
}

static void expect(Cart *c, uint16_t pc, const unsigned *expected, unsigned n) {
    Sa1 *d = c->deviceState;
    count = 0;
    assert(sa1_step(c) == n && count == n);
    assert(d->cpu.pc == pc);
    for (unsigned i = 0; i < n; ++i) assert(events[i] == expected[i]);
}
#define STEP(pc, ...) expect(c, pc, (unsigned[]){__VA_ARGS__}, \
    sizeof((unsigned[]){__VA_ARGS__}) / sizeof(unsigned))

static void instruction_trace(Snes *s) {
    Cart *c = s->cart;
    Sa1 *d = c->deviceState;
    Cpu *p = &d->cpu;
    read_bus = p->read;
    write_bus = p->write;
    idle_bus = p->idle;
    p->read = read_trace;
    p->write = write_trace;
    p->idle = idle_trace;
    const uint8_t code[] = {
        0xa2,0, 0x9a, 0xa9,0x55, 0x48, 0x48, 0x68, 0x68, // emulation stack wrap
        0x18, 0xfb, 0xc2,0x30, 0xa2,0x67,0x45, 0xf8, 0x18,
        0xa9,0x99,0x99, 0x69,1,0, 0xe9,1,0, 0x8d,0xff,0x30,
        0xe2,0x30, 0x38, 0xfb, 0xcb, 0xdb,
    };
    memcpy(c->rom + 0x1000, code, sizeof code);
    assert(!sa1_step(c));
    snes_cpuWrite(s, 0x2204, 0x90);
    snes_cpuWrite(s, 0x2200, 0x43); // release into external wait
    assert(!sa1_step(c));
    snes_cpuWrite(s, 0x2204, 0x91); // next reset only
    snes_cpuWrite(s, 0x2200, 3);
    write_bus(c, 0x222a, 3);
    Cpu host;
    memcpy(&host, s->cpu, sizeof host);
    uint64_t cycles = s->cycles;
    uint8_t open = s->openBus;
    STEP(0x9000, 0,IDLE,0x100,0x1ff,0x1fe,0xfffc,0xfffd);
    assert(p->sp == 0x1fd && p->e && p->i && p->mf && p->xf);
    STEP(0x9002, 0x9000,0x9001);
    STEP(0x9003, 0x9002,IDLE);
    assert(p->sp == 0x100);
    STEP(0x9005, 0x9003,0x9004);
    STEP(0x9006, 0x9005,IDLE,WRITE|0x100);
    assert(p->sp == 0x1ff);
    STEP(0x9007, 0x9006,IDLE,WRITE|0x1ff);
    STEP(0x9008, 0x9007,IDLE,IDLE,0x1ff);
    STEP(0x9009, 0x9008,IDLE,IDLE,0x100);
    assert(p->a == 0x55 && p->sp == 0x100);
    STEP(0x900a, 0x9009,IDLE);
    STEP(0x900b, 0x900a,IDLE);
    STEP(0x900d, 0x900b,0x900c,IDLE);
    assert(!p->e && !p->mf && !p->xf);
    STEP(0x9010, 0x900d,0x900e,0x900f);
    assert(p->x == 0x4567);
    STEP(0x9011, 0x9010,IDLE);
    STEP(0x9012, 0x9011,IDLE);
    STEP(0x9015, 0x9012,0x9013,0x9014);
    STEP(0x9018, 0x9015,0x9016,0x9017);
    assert(!p->a && p->c && p->z && p->d);
    STEP(0x901b, 0x9018,0x9019,0x901a);
    assert(p->a == 0x9999 && !p->c && p->n && !p->z);
    STEP(0x901e, 0x901b,0x901c,0x901d,WRITE|0x30ff,WRITE|0x3100);
    assert(d->iram[255] == 0x99 && d->iram[256] == 0x99);
    STEP(0x9020, 0x901e,0x901f,IDLE);
    assert(p->mf && p->xf && p->x == 0x67);
    STEP(0x9021, 0x9020,IDLE);
    STEP(0x9022, 0x9021,IDLE);
    assert(p->e);
    STEP(0x9023, 0x9022,IDLE,IDLE);
    assert(p->waiting);
    STEP(0x9023, WAIT);
    cpu_setIrq(p, true); // masked IRQ wakes without vectoring
    STEP(0x9023, IDLE,IDLE);
    assert(!p->waiting && !p->intWanted);
    STEP(0x9024, 0x9023,IDLE,IDLE);
    assert(p->stopped);
    cpu_nmi(p);
    STEP(0x9024, WAIT);
    assert(p->stopped && s->cycles == cycles && s->openBus == open);
    assert(!memcmp(&host, s->cpu, sizeof host));
    snes_cpuWrite(s, 0x2200, 0);
    STEP(0x9024, WAIT);
    snes_cpuWrite(s, 0x2200, 0x20);
    assert(!sa1_step(c));
    snes_cpuWrite(s, 0x2200, 0);
    STEP(0x9100, 0,IDLE,0x100,0x1ff,0x1fe,0xfffc,0xfffd);
    assert(!p->d && !p->stopped && !p->irqWanted && !p->nmiWanted);
    puts("PASS ordered instruction bus traces, flags, stack wrap, WAI, STP and reset edges");
}

static void memory(Snes *s) {
    Cart *c = s->cart;
    Sa1 *d = c->deviceState;
    memset(c->ram, 0, c->ramSize);
    snes_cpuWrite(s, 0x2229, 0xff);
    snes_cpuWrite(s, 0x2226, 0x80);
    snes_cpuWrite(s, 0x2224, 1);
    snes_cpuWrite(s, 0x2200, 9);
    snes_cpuWrite(s, 0x0001, 0x91);
    snes_cpuWrite(s, 0x3001, 0x92);
    write_bus(c, 0x800001, 0x93);
    assert(read_bus(c, 1) == 0x92 && s->ram[1] == 0x91);
    write_bus(c, 0x222a, 0x01);
    write_bus(c, 0x003001, 0x94);
    write_bus(c, 0x000100, 0x1b);
    assert(read_bus(c, 0xbf0001) == 0x94 && !read_bus(c, 0x3100));
    write_bus(c, 0x802222, 0x83);
    write_bus(c, 0x002200, 0x20);
    write_bus(c, 0x002224, 5);
    assert(d->banks[2] == 2 && d->bmaps == 1 && read_bus(c, 0xbf2301) == 9);
    snes_cpuWrite(s, 0x2222, 0x83);
    assert(read_bus(c, 0x808000) == 96 && read_bus(c, 0xe00000) == 96);
    write_bus(c, 0x2209, 0x5c);
    assert(snes_cpuRead(s, 0x2300) == 0x5c);
    write_bus(c, 0x220a, 0xff);
    write_bus(c, 0x220f, 0x36);
    snes_cpuWrite(s, 0x220a, 0);
    snes_cpuWrite(s, 0x220f, 0);
    assert(d->cie == 0xf0 && d->hostVectors[3] == 0x36);
    write_bus(c, 0x4200, 0xa5);
    assert(read_bus(c, 0x2100) == 0xa5 && !s->nmiEnabled);
    write_bus(c, 0x400000, 1);
    assert(!c->ram[0]);
    write_bus(c, 0x2227, 0x80);
    write_bus(c, 0x2225, 2);
    write_bus(c, 0xbf6000, 0x7d);
    assert(read_bus(c, 0x5c4000) == 0x7d && !snes_cpuRead(s, 0x6000));
    for (unsigned bits = 2; bits <= 4; bits += 2) {
        unsigned pixels = 8 / bits, mask = (1u << bits) - 1;
        write_bus(c, 0x223f, bits == 2 ? 0x80 : 0);
        for (unsigned page = 0; page < 128; ++page) {
            write_bus(c, 0x2225, 0x80 | page);
            unsigned byte = (8192 * page + 8192) / pixels - 1;
            byte %= c->ramSize;
            c->ram[byte] = 0x96;
            unsigned expected = 0x96;
            for (unsigned j = 0; j < pixels; ++j) {
                unsigned shift = j * bits;
                unsigned a = 0x7fff - (pixels - 1 - j);
                unsigned linear = 0x600000 + 8192 * page + (a & 8191);
                assert(read_bus(c, linear) == ((expected >> shift) & mask));
                write_bus(c, a, 0xf1 + j);
                expected = (expected & ~(mask << shift)) | (((0xf1 + j) & mask) << shift);
                assert(c->ram[byte] == expected);
                write_bus(c, linear + 0x100000, 0);
                expected &= ~(mask << shift);
                assert(read_bus(c, a) == 0 && c->ram[byte] == expected);
            }
        }
    }
    puts("PASS separate CPU buses, register ownership, I-RAM aliases and every bitmap page");
}

// Feed both CPU instances the same instructions and low-memory operands.
// This checks callback routing across every opcode, independently of the
// hand-written expectations above. Both sides use the same interpreter.
static void all_opcodes(Snes *s) {
    Cart *c = s->cart;
    Sa1 *d = c->deviceState;
    Cpu *p = &d->cpu;
    StateHandler *a = sh_init(true, NULL, 0), *b = sh_init(true, NULL, 0);
    d->ciwp = 0xff;
    d->ccnt = 0;
    for (unsigned mode = 0; mode < 5; ++mode) {
        for (unsigned opcode = 0; opcode < 256; ++opcode) {
            cpu_reset(s->cpu, true);
            s->cpu->resetWanted = false;
            s->cpu->pc = 0x400;
            s->cpu->sp = 0x140;
            s->cpu->i = true;
            s->cpu->a = 0x1234;
            s->cpu->x = 4;
            s->cpu->y = 2;
            s->cpu->e = mode == 4;
            s->cpu->mf = mode == 4 || (mode & 1);
            s->cpu->xf = mode == 4 || (mode & 2);
            *p = *s->cpu;
            p->mem = c;
            p->read = read_bus;
            p->write = write_bus;
            p->idle = idle_bus;
            memset(d->iram, 0, sizeof d->iram);
            d->iram[0x400] = opcode;
            d->iram[0x401] = 5;
            d->iram[5] = 0x50;
            d->iram[0x50] = 0x31;
            memcpy(s->ram, d->iram, sizeof d->iram);
            cpu_runOpcode(s->cpu);
            assert(sa1_step(c));
            a->offset = b->offset = 0;
            cpu_handleState(s->cpu, a);
            cpu_handleState(p, b);
            assert(a->offset == b->offset && !memcmp(a->data, b->data, a->offset));
            assert(!memcmp(s->ram, d->iram, sizeof d->iram));
        }
    }
    sh_free(a);
    sh_free(b);
    puts("PASS 256 opcodes in emulation and all four native width combinations");
}

void check_sa1_cpu(Snes *s) {
    instruction_trace(s);
    snes_reset(s, true);
    memory(s);
    snes_reset(s, true);
    all_opcodes(s);
    snes_reset(s, true);
    assert(!sa1_step(s->cart));
}
