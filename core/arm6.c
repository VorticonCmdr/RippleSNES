// ARMv3 in 32-bit ARM state. Reference for pipeline and instruction timing:
// ares ARM7TDMI, Copyright (c) 2004-2025 ares team, Near et al.
// See ares.license.txt. Thumb and ARMv4 transfers are outside this model.
#include "arm6.h"

#define N 0x80000000u
#define Z 0x40000000u
#define C 0x20000000u
#define V 0x10000000u
#define BIT(n) (1u << (n))
enum { USER=16, FIQ=17, IRQ=18, SVC=19, ABT=23, UND=27 };

static unsigned bank(uint32_t psr) {
    switch (psr & 31) {
    case FIQ: return 1;
    case IRQ: return 2;
    case SVC: return 3;
    case ABT: return 4;
    case UND: return 5;
    default: return 0;
    }
}

static void switch_psr(Arm6 *a, uint32_t psr) {
    unsigned from=bank(a->cpsr), to=bank(psr);
    if (!to && (psr & 31) != USER) return;
    if (from != to) {
        for (unsigned i=0; i<2; ++i) {
            a->pair[from][i]=a->r[13+i];
            a->r[13+i]=a->pair[to][i];
        }
        if (from==1 || to==1) {
            for (unsigned i=0; i<5; ++i) {
                uint32_t tmp=a->alt[i];
                a->alt[i]=a->r[8+i];
                a->r[8+i]=tmp;
            }
        }
    }
    a->cpsr=psr & 0xf00000dfu;
}

static void put(Arm6 *a, unsigned reg, uint32_t value) {
    if (reg==15) {
        value &= ~3u;
        a->fill=0;
    }
    a->r[reg]=value;
}

static void trap(Arm6 *a, unsigned mode, unsigned vector) {
    uint32_t old=a->cpsr;
    switch_psr(a, (old & ~31u) | mode | 128);
    a->spsr[bank(mode)]=old;
    a->r[14]=a->r[15]-4;
    put(a,15,vector);
}

void arm6_reset(Arm6 *a) {
    *a=(Arm6){.cpsr=0xd3};
    for (unsigned i=0;i<6;i++) a->spsr[i]=USER;
    a->spsr[bank(SVC)]=0x50;
}

static bool condition(unsigned cond, uint32_t f) {
    bool test;
    switch (cond >> 1) {
    case 0: test=f & Z; break;
    case 1: test=f & C; break;
    case 2: test=f & N; break;
    case 3: test=f & V; break;
    case 4: test=(f & (C|Z))==C; break;
    case 5: test=!!(f & N)==!!(f & V); break;
    case 6: test=!(f & Z) && (!!(f & N)==!!(f & V)); break;
    default: test=true; break;
    }
    return test ^ (cond & 1);
}

static uint32_t rotate(uint32_t v, unsigned n) {
    return n ? (v >> n) | (v << (32-n)) : v;
}

static void execute(Arm6 *a, uint32_t op) {
    if (!condition(op>>28,a->cpsr)) return;
    unsigned d=(op>>12)&15, m=op&15, b=bank(a->cpsr);
    if (((op>>25)&7)==5) {
        if (op & BIT(24)) a->r[14]=a->r[15]-4;
        uint32_t offset=((op & 0xffffff) ^ BIT(23))-BIT(23);
        put(a,15,a->r[15]+(offset<<2));
    } else if ((op & 0x0f000000)==0x0f000000) {
        trap(a,SVC,8);
    } else if ((op & 0x0fbf0fff)==0x010f0000) {
        put(a,d,(op & BIT(22)) ? a->spsr[b] : a->cpsr);
    } else if ((op & 0x0fb0fff0)==0x0120f000 || (op & 0x0fb0f000)==0x0320f000) {
        uint32_t v=op & BIT(25) ? rotate(op&255,2*((op>>8)&15)) : a->r[m];
        unsigned mask=(op & BIT(19) ? 0xf0000000u : 0) | (b && (op & BIT(16)) ? 0xdfu : 0);
        if (op & BIT(22)) {
            if (b) a->spsr[b]=(a->spsr[b]&~mask) | (v&mask) | 16;
        } else switch_psr(a,(a->cpsr&~mask) | (v&mask) | 16);
    } else if ((op & 0x0fffffff)==0x01b0f00e) {
        put(a,15,a->r[14]); // MOVS pc,lr
        if (b) switch_psr(a,a->spsr[b]);
    } else trap(a,UND,4);
}

// One bus or internal cycle. A true result marks an instruction boundary.
bool arm6_tick(Arm6 *a, St018Bus *bus) {
    if (a->fill) a->r[15]+=4;
    a->op=a->decode;
    a->decode=a->fetch;
    a->fetch=st018_read(bus,a->r[15],false,a->fetch);
    if (a->fill<2) {
        ++a->fill;
        return false;
    }
    execute(a,a->op);
    return true;
}
