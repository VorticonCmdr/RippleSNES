// ARM6 bus layout from the pinned ares ARMDSP. See ares.license.txt.
#include "st018_bus.h"

static uint32_t memory(const uint8_t *base, unsigned offset, bool byte) {
    if (byte) return base[offset];
    const uint8_t *p = base + (offset & ~3u);
    return p[0] | p[1] << 8 | p[2] << 16 | (uint32_t)p[3] << 24;
}

uint32_t st018_read(St018Bus *b, uint32_t address, bool byte, uint32_t fetch) {
    switch (address >> 29) {
    case 0: return memory(b->program, address & (ST018_CODE-1), byte);
    case 2: return 0;
    case 3: return 0x40404001;
    case 5: return memory(b->data, address & (ST018_DATA-1), byte);
    case 7: return memory(b->ram, address & (ST018_RAM-1), byte);
    default: return fetch;
    }
}

void st018_write(St018Bus *b, uint32_t address, bool byte, uint32_t value) {
    if ((address >> 29) != 7) return;
    unsigned offset = address & (ST018_RAM-1);
    if (byte) b->ram[offset] = value;
    else {
        offset &= ~3u;
        for (unsigned i=0; i<4; i++) b->ram[offset+i] = value >> (8*i);
    }
}
