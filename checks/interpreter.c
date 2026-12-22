// The driver inserts observation calls at the end of each CPU bus cycle.
#include "snes.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#ifdef ACCESS_TEST
void exercise_access(Snes *s);
#endif
static unsigned accesses;
#ifdef CACHED
unsigned lookups, misses;
#endif
void observe(Snes *s, unsigned kind, unsigned address, unsigned data) {
    uint32_t row[] = {s->cycles, kind, address, data, s->openBus, s->cpu->pc,
                      s->cpu->k, s->cpu->intWanted, s->cpu->irqWanted, s->cpu->nmiWanted};
    fwrite(row, sizeof row, 1, stdout);
#ifdef ACCESS_TEST
    uint32_t hardware[] = {s->hPos, s->vPos, s->clockEvent, s->irqCondition, s->inIrq,
        s->autoJoyTimer, s->dma->dmaState, s->dma->hdmaInitRequested, s->dma->hdmaRunRequested};
    fwrite(hardware, sizeof hardware, 1, stdout);
    fwrite(&s->apuCatchupCycles, sizeof(double), 1, stdout);
#endif
    accesses++;
}

static void snapshot(Snes *s) {
    StateHandler *sh = sh_init(true, NULL, 0);
    cpu_handleState(s->cpu, sh);
    fwrite(sh->data, 1, sh->offset, stdout);
    sh_free(sh);
}

static void dispatch(Cpu *cpu) {
#ifdef GROUPED
    cpu_runGroup(cpu);
#else
    cpu_runOpcode(cpu);
#endif
}

static void instructions(Snes *s) {
    Cpu *cpu = s->cpu;
    for (unsigned mode = 0; mode < 5; ++mode) {
        for (unsigned op = 0; op < 256; ++op) {
            for (unsigned wrap = 0; wrap < 2; ++wrap) {
                snes_reset(s, true);
                cpu->resetWanted = false;
                cpu->e = mode == 4;
                cpu->xf = cpu->e || (mode & 1);
                cpu->mf = cpu->e || (mode & 2);
                cpu->a = 0x8099;
                cpu->x = cpu->xf ? 0xfe : 0x10fe;
                cpu->y = cpu->xf ? 3 : 0x2003;
                cpu->sp = wrap ? 0x1ff : 0x100;
                cpu->dp = 0x11;
                cpu->c = cpu->d = cpu->n = wrap;
                cpu->z = cpu->v = !wrap;
                cpu->i = false;
                cpu->db = 0x7f;
                cpu->k = 0x7e;
                cpu->pc = wrap ? 0xffff : 0x8100;
                s->ram[cpu->pc] = op;
                s->ram[(uint16_t)(cpu->pc + 1)] = 0x7f;
                s->ram[(uint16_t)(cpu->pc + 2)] = 0xfe;
                s->ram[(uint16_t)(cpu->pc + 3)] = 0x7e;
                s->ram[0x100] = 0x63;
                s->ram[0x101] = 0xb9;
                // VBlank begins during the opcode fetch, forcing a group
                // exit after this instruction. Also sample IRQ at H=4.
                s->vPos = 225;
                s->hIrqEnabled = true;
                s->hTimer = 1;
                s->nmiEnabled = wrap;
                dispatch(cpu);
                assert(s->inVblank);
                snapshot(s);
            }
        }
    }
}

static void rewrite(Snes *s) {
    // Warm the same PC and then change the immediate width, bank and
    // opcode, including a DMA transfer just before the opcode fetch.
    snes_reset(s, true);
    Cpu *cpu = s->cpu;
    cpu->resetWanted = false;
    cpu->xf = true;
    s->cart->rom[0] = 0xa2; // LDX
    for (unsigned i = 0; i < 6; ++i) {
        cpu->mf = i != 2;
        cpu->k = i == 3 ? 0x7f : 0x7e;
        cpu->pc = 0x2000;
        uint8_t *code = s->ram + (i == 3 ? 0x12000 : 0x2000);
        code[0] = 0xa9; // LDA
        code[1] = 0x31 + i;
        code[2] = 0x42;
        if (i == 5) {
            s->ramAdr = 0x2000;
            dma_write(s->dma, 0, 0);
            dma_write(s->dma, 1, 0x80);
            dma_write(s->dma, 2, 0);
            dma_write(s->dma, 3, 0x80);
            dma_write(s->dma, 4, 0);
            dma_write(s->dma, 5, 1);
            dma_write(s->dma, 6, 0);
            dma_startDma(s->dma, 1, false);
            dma_handleDma(s->dma, 6);
        }
        // Re-enter VBlank at the same PC without resetting cache state.
        s->vPos = 225;
        s->hPos = 0;
        s->inVblank = false;
#ifdef EVENTS
        s->clockEvent = 0;
#endif
        dispatch(cpu);
        snapshot(s);
        if (i == 2) assert(cpu->a == 0x4233);
        if (i == 5) assert(cpu->x == 0x36 && cpu->a == 0x4235);
    }
}

int main(void) {
    uint8_t rom[32768] = {0};
    Snes *s = snes_init();
    cart_load(s->cart, 1, rom, sizeof rom, 0);
#ifdef ACCESS_TEST
    exercise_access(s);
    cart_load(s->cart, 1, rom, sizeof rom, 0);
#endif
    instructions(s);
    rewrite(s);
    // Compare uninterrupted execution as well as forced group exits.
    for (unsigned program = 0; program < 2; ++program) {
        if (fread(rom, 1, sizeof rom, stdin) != sizeof rom) return 1;
        cart_load(s->cart, 1, rom, sizeof rom, 0);
        snes_reset(s, true);
#ifdef CACHED
        lookups = misses = 0;
#endif
        for (int i = 0; i < 3; ++i) {
            snes_runFrame(s);
            snapshot(s);
            fwrite(s->ram, 1, sizeof s->ram, stdout);
        }
#ifdef CACHED
        assert(misses && misses < lookups);
        fprintf(stderr, "%s cache hits %u/%u\n", program ? "ram-code" : "cpu-loop",
                lookups - misses, lookups);
#endif
    }
    fprintf(stderr, "%u CPU bus accesses\n", accesses);
    snes_free(s);
    return fflush(stdout) || ferror(stdout);
}
