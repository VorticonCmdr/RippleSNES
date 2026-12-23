// ARM6 bus layout from the pinned ares ARMDSP. See ares.license.txt.
#include "st018_bus.h"

void st018_bridge_reset(St018Bus *b) {
    b->bridge=(St018Bridge){.boot=65536};
}

// The references expose a 24-bit countdown but no verified IRQ action.
void st018_timer(St018Bus *b, uint32_t n) {
    uint32_t *timer=&b->bridge.timer;
    *timer=*timer>n ? *timer-n : 0;
}

uint8_t st018_host(St018Bus *b, unsigned address, bool write, uint8_t v) {
    St018Bridge *p=&b->bridge;
    switch (address&6) {
    case 0:
        if (!write && (p->status&1)) {
            p->status&=~1u;
            return p->reply;
        }
        break;
    case 2:
        if (write) {
            p->input=v;
            p->status|=8;
        } else p->status&=~4u;
        break;
    case 4:
        if (!write) return p->status;
        if ((v&1) && !p->reset) st018_bridge_reset(b);
        p->reset=v&1;
        break;
    }
    return 0;
}

static uint32_t arm_read(St018Bridge *p, unsigned offset) {
    if (offset==0x20) return p->status;
    if (offset==0x10 && (p->status&8)) {
        p->status&=~8u;
        return p->input;
    }
    return 0;
}

static void arm_write(St018Bridge *p, unsigned offset, uint8_t value) {
    switch (offset) {
    case 0: p->status|=1; p->reply=value; break;
    case 0x10: p->status|=4; break;
    case 0x20: case 0x24: case 0x28: {
        unsigned shift=(offset-0x20)*2;
        p->latch=(p->latch & ~(255u<<shift)) | ((uint32_t)value<<shift);
        break;
    }
    case 0x2c: p->timer=p->latch; break;
    }
}

static uint32_t memory(const uint8_t *base, unsigned offset, bool byte) {
    if (byte) return base[offset];
    const uint8_t *p = base + (offset & ~3u);
    return p[0] | p[1] << 8 | p[2] << 16 | (uint32_t)p[3] << 24;
}

uint32_t st018_read(St018Bus *b, uint32_t address, bool byte, uint32_t fetch) {
    switch (address >> 29) {
    case 0: return memory(b->program, address & (ST018_CODE-1), byte);
    case 2: return arm_read(&b->bridge, address & 63);
    case 3: return 0x40404001;
    case 5: return memory(b->data, address & (ST018_DATA-1), byte);
    case 7: return memory(b->ram, address & (ST018_RAM-1), byte);
    default: return fetch;
    }
}

void st018_write(St018Bus *b, uint32_t address, bool byte, uint32_t value) {
    if ((address >> 29) == 2) arm_write(&b->bridge,address & 63,value);
    if ((address >> 29) != 7) return;
    unsigned offset = address & (ST018_RAM-1);
    if (byte) b->ram[offset] = value;
    else {
        offset &= ~3u;
        for (unsigned i=0; i<4; i++) b->ram[offset+i] = value >> (8*i);
    }
}
