// Feed a single CPU instruction a prescribed stream of bus values. Compare
// each active address, direction and byte, and count inactive cycles too.
#include "cpu.c"
static uint32_t *bus;
static unsigned count;
static unsigned mismatch;
static uint8_t cycle(uint32_t address, unsigned kind, unsigned value) {
    if (!count) {
        mismatch = 1;
        return 0;
    }
    --count;
    if (bus[1] != kind || (kind && bus[0] != address) ||
        (kind == 2 && bus[2] != value)) mismatch = 1;
    uint8_t result = bus[2];
    bus += 3;
    return result;
}
static uint8_t read_byte(void *m, uint32_t a) { return cycle(a, 1, 0); }
static void write_byte(void *m, uint32_t a, uint8_t v) { cycle(a, 2, v); }
static void idle(void *m, bool wait) { cycle(0, 0, 0); }

int compare(uint32_t *v) {
    Cpu cpu = {.read = read_byte, .write = write_byte, .idle = idle,
               .pc = v[0], .sp = v[1], .a = v[3], .x = v[4], .y = v[5],
               .db = v[6], .dp = v[7], .k = v[8], .e = v[9]};
    cpu_setFlags(&cpu, v[2]); // enforce the page-one stack and emulation widths
    count = v[20];
    bus = v + 21;
    mismatch = 0;
    cpu_runOpcode(&cpu);
    uint32_t out[] = {cpu.pc, cpu.sp, cpu_getFlags(&cpu), cpu.a, cpu.x, cpu.y,
                      cpu.db, cpu.dp, cpu.k, cpu.e};
    for (unsigned i = 0; i < 10; ++i) if (out[i] != v[10 + i]) return 1 + i;
    return count || mismatch ? 11 : 0;
}
