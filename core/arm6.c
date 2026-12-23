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

static uint32_t shift(uint32_t x, unsigned kind, unsigned n, bool immediate, unsigned *carry) {
    if (!n) {
        if (!immediate || !kind) return x;
        if (kind==3) {
            uint32_t v=(*carry<<31)|(x>>1);
            *carry=x&1;
            return v;
        }
        n=32;
    }
    switch (kind) {
    case 0:
        *carry=n<=32 ? (x>>(32-n))&1 : 0;
        return n<32 ? x<<n : 0;
    case 1:
        *carry=n<=32 ? (x>>(n-1))&1 : 0;
        return n<32 ? x>>n : 0;
    case 2:
        if (n>32) n=32;
        *carry=(x>>(n-1))&1;
        return n==32 ? 0u-(x>>31) : (uint32_t)((int32_t)x>>n);
    default:
        x=rotate(x,n&31);
        *carry=x>>31;
        return x;
    }
}

static uint32_t nz(uint32_t v) {
    return (v & N) | (v ? 0 : Z);
}

static void alu(Arm6 *a, uint32_t op) {
    unsigned code=(op>>21)&15, n=(op>>16)&15, d=(op>>12)&15, m=op&15;
    unsigned carry=!!(a->cpsr & C), shifter=carry;
    uint32_t x=a->r[n], y, result;
    if (op & BIT(25)) {
        unsigned rot=((op>>8)&15)*2;
        y=rotate(op&255,rot);
        if (rot) shifter=y>>31;
    } else {
        bool reg=op&16;
        unsigned distance=reg ? a->r[(op>>8)&15]&255 : (op>>7)&31;
        if (reg) {
            a->idle=1;
            if (n==15) x+=4;
        }
        y=shift(a->r[m]+(reg && m==15 ? 4 : 0),(op>>5)&3,distance,!reg,&shifter);
    }
    unsigned flags=(a->cpsr & V) | (shifter ? C : 0);
    switch (code) {
    case 0: case 8: result=x&y; break;
    case 1: case 9: result=x^y; break;
    case 12: result=x|y; break;
    case 13: result=y; break;
    case 14: result=x&~y; break;
    case 15: result=~y; break;
    default: {
        if (code==3 || code==7) { uint32_t t=x; x=y; y=t; }
        bool sub=code==2 || code==3 || code==6 || code==7 || code==10;
        if (sub) y=~y;
        if (code<5 || code>7) carry=sub;
        uint64_t sum=(uint64_t)x+y+carry;
        result=(uint32_t)sum;
        flags=(sum>>32 ? C : 0) | ((~(x^y) & (x^result) & N) ? V : 0);
        break;
    }
    }
    if (op & BIT(20)) a->cpsr=(a->cpsr&255) | nz(result) | flags;
    if (code<8 || code>11) {
        put(a,d,result);
        unsigned b=bank(a->cpsr);
        if (d==15 && (op&BIT(20)) && b) switch_psr(a,a->spsr[b]);
    }
}

static void multiply(Arm6 *a, uint32_t op) {
    unsigned d=(op>>16)&15;
    uint32_t y=a->r[(op>>8)&15], v=a->r[op&15]*y;
    a->idle=1;
    for (unsigned n=8;n<=24;n+=8)
        if ((y>>n) && (y>>n)!=(UINT32_MAX>>n)) ++a->idle;
    if (op & BIT(21)) {
        v+=a->r[(op>>12)&15];
        ++a->idle;
    }
    if (d!=15) a->r[d]=v;
    if (op & BIT(20)) a->cpsr=(a->cpsr & ~(N|Z))|nz(v);
}

// Bus operations run on subsequent ticks. A blocked host can observe a
// partially completed block transfer, including its writeback.
enum { SINGLE=1, SWAP_READ, SWAP_WRITE, BLOCK };

static void begin_transfer(Arm6 *a, uint32_t op) {
    unsigned n=(op>>16)&15, d=(op>>12)&15;
    uint32_t base=a->r[n], offset=op&4095;
    bool pre=op & BIT(24), up=op & BIT(23);
    if ((op>>25 & 7)==4) {
        a->mask=op&65535;
        unsigned span=a->mask ? 4*__builtin_popcount(a->mask) : 64;
        if (!a->mask) a->mask=BIT(15);
        a->end=up ? base+span : base-span;
        a->address=(up ? base : a->end) + (pre==up ? 4 : 0);
        a->pending=BLOCK;
        return;
    }
    if (op & BIT(25)) {
        unsigned carry=!!(a->cpsr&C);
        offset=shift(a->r[op&15], (op>>5)&3, (op>>7)&31, true, &carry);
    }
    a->end=up ? base+offset : base-offset;
    a->address=pre ? a->end : base;
    a->value=a->r[d]+(d==15 ? 4 : 0);
    a->pending=SINGLE;
}

static uint32_t *transfer_reg(Arm6 *a, unsigned r, bool user) {
    if (user && r>=8 && r<=14) {
        unsigned b=bank(a->cpsr);
        if (b && r>=13) return &a->pair[0][r-13];
        if (b==1) return &a->alt[r-8];
    }
    return &a->r[r];
}

static void transfer(Arm6 *a, St018Bus *bus) {
    unsigned op=a->op, n=(op>>16)&15, d=(op>>12)&15, phase=a->pending;
    bool load=op & BIT(20), byte=op & BIT(22);
    a->pending=0;
    if (phase==BLOCK) {
        unsigned reg=__builtin_ctz(a->mask);
        bool user=byte && (!load || !(op & BIT(15)));
        uint32_t *p=transfer_reg(a,reg,user);
        if (load) {
            uint32_t v=st018_read(bus,a->address,false,a->fetch);
            if (reg==15) put(a,reg,v);
            else *p=v;
        } else st018_write(bus,a->address,false,*p+(reg==15 ? 4 : 0));
        if ((op&BIT(21)) && n!=15 && (!load || !(op & BIT(n))))
            *transfer_reg(a,n,user)=a->end;
        a->address+=4;
        a->mask &= a->mask-1;
        if (a->mask) a->pending=BLOCK;
        else if (load) {
            a->idle=1;
            unsigned b=bank(a->cpsr);
            if (reg==15 && byte && b) switch_psr(a,a->spsr[b]);
        }
        return;
    }
    if (phase==SWAP_READ || (phase==SINGLE && load)) {
        uint32_t word=st018_read(bus,a->address,byte,a->fetch);
        a->value=byte ? word&255 : rotate(word,8*(a->address&3));
        if (phase==SWAP_READ) {
            a->pending=SWAP_WRITE;
            return;
        }
    } else {
        unsigned m=op&15;
        uint32_t v=phase==SWAP_WRITE ? a->r[m]+(m==15 ? 4 : 0) : a->value;
        st018_write(bus,a->address,byte,v);
    }
    if (phase==SINGLE && (!(op&BIT(24)) || (op&BIT(21)))) put(a,n,a->end);
    if (phase==SWAP_WRITE || load) {
        put(a,d,a->value);
        a->idle=1;
    }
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
    } else if ((op & 0x0fc000f0)==0x00000090) {
        multiply(a,op);
    } else if ((op & 0x0fb00ff0)==0x01000090) {
        a->address=a->r[(op>>16)&15];
        a->pending=SWAP_READ;
    } else if ((op & 0x0e000090)==0x90 || (op & 0x0e000010)==0x06000010 ||
               (op & 0x0c000000)==0 && (op & 0x01900000)==0x01000000) {
        trap(a,UND,4);
    } else if ((op>>26 & 3)==0) {
        alu(a,op);
    } else if ((op>>26 & 3)==1 || (op>>25 & 7)==4) {
        begin_transfer(a,op);
    } else trap(a,UND,4);
}

// One bus or internal cycle. A true result marks an instruction boundary.
bool arm6_tick(Arm6 *a, St018Bus *bus) {
    if (a->idle) return --a->idle==0;
    if (a->pending) {
        transfer(a,bus);
        return !a->pending && !a->idle;
    }
    if (a->fill) a->r[15]+=4;
    a->op=a->decode;
    a->decode=a->fetch;
#if ST018_STAGE >= 144
    if (a->r[15]<0x20000000) {
        __builtin_memcpy(&a->fetch,bus->program+(a->r[15]&(ST018_CODE-1)),4);
    } else
#endif
    a->fetch=st018_read(bus,a->r[15],false,a->fetch);
    if (a->fill<2) {
        ++a->fill;
        return false;
    }
    execute(a,a->op);
    return !a->pending && !a->idle;
}

bool arm6_valid(const Arm6 *a) {
    if ((a->cpsr & ~0xf00000dfu) || (!bank(a->cpsr) && (a->cpsr&31)!=USER) ||
        a->fill>2 || (a->r[15]&3) || a->idle>5 || a->pending>BLOCK ||
        (a->pending && (a->idle || a->fill!=2)) || a->mask>65535) return false;
    for (unsigned i=0;i<6;i++) {
        uint32_t psr=a->spsr[i];
        if ((psr & ~0xf00000dfu) || !(psr & 16)) return false;
    }
    if (a->pending==BLOCK) {
        unsigned list=a->op&65535;
        if (!list) list=BIT(15);
        return a->mask && (a->op>>25&7)==4 && (list & (a->mask | (0u-a->mask))) == a->mask;
    }
    if (a->mask) return false;
    if (a->pending==SINGLE) return (a->op>>26&3)==1;
    if (a->pending) return (a->op&0x0fb00ff0)==0x01000090;
    return true;
}

#if ST018_STAGE >= 144
// Recognize a completed, side-effect-free status poll in immutable ARM ROM.
// A pre-indexed LDRB, immediate TST and taken BEQ/BNE back to the load
// cost seven clocks including two refill fetches. Repeating the loop
// preserves the pipeline, flags, loaded byte and transfer bookkeeping.
// Check the current byte again because the host may just have posted data.
static bool polling(const Arm6 *a, const St018Bus *bus) {
    uint32_t pc=a->r[15];
    if (a->fill || a->idle || a->pending || pc>0x1fffffef ||
        (a->op & ~BIT(28))!=0x0afffffc) return false;
    const uint8_t *base=bus->program;
    uint32_t load, test, branch;
    __builtin_memcpy(&load,base+(pc & (ST018_CODE-1)),4);
    __builtin_memcpy(&test,base+((pc+4)&(ST018_CODE-1)),4);
    __builtin_memcpy(&branch,base+((pc+8)&(ST018_CODE-1)),4);
    unsigned n=(load>>16)&15, d=(load>>12)&15;
    if ((load>>20)!=0xe5d || n==15 || d==15 || n==d ||
        (test & ~255u)!=(0xe3100000u | (d<<16)) || branch!=a->op) return false;
    uint32_t address=a->r[n]+(load&4095);
    unsigned status=bus->bridge.status;
    return (address & 0xe000003fu)==0x40000020 && a->r[d]==status &&
           (a->cpsr & (N|Z))==nz(status & test & 255) && condition(branch>>28,a->cpsr);
}
#endif

void arm6_run(Arm6 *a, St018Bus *bus, uint32_t n) {
    while (n) {
#if ST018_STAGE >= 144
        if (!a->fill && n>=7 && polling(a,bus)) {
            st018_timer(bus,n-n%7);
            n%=7;
            if (!n) return;
        }
        if (a->idle) {
            unsigned skip=a->idle<n ? a->idle : n;
            st018_timer(bus,skip);
            a->idle-=skip;
            n-=skip;
            continue;
        }
#endif
        if (bus->bridge.timer) --bus->bridge.timer;
        arm6_tick(a,bus);
        --n;
    }
}
