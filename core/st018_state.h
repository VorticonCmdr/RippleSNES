// Device record v1 for little-endian Wasm. All fields are bytes or u32.
// The save RAM precedes this record. No ROM bytes or pointers are included.
_Static_assert(sizeof(Arm6)==50*4 && sizeof(St018Bridge)==7*4, "ST018 layout");
enum { ST018_TAIL=32+4+sizeof(St018Bridge)+sizeof(Arm6) };

static void st018_state(Cart *c, StateHandler *sh) {
    St018 *d=c->deviceState;
    if (!sh->saving) d->last=c->snes->cycles;
    sh_handleByteArray(sh,d->bus.ram,ST018_RAM);
    sh_handleByteArray(sh,d->bus.identity,32);
    sh_handleInts(sh,&d->phase,NULL);
    sh_handleByteArray(sh,(uint8_t *)&d->bus.bridge,sizeof d->bus.bridge);
    sh_handleByteArray(sh,(uint8_t *)&d->cpu,sizeof d->cpu);
}

bool st018_valid_state(const uint8_t *input, unsigned length, const Cart *c) {
    enum { CYCLES=74 };
    if (length<CYCLES+8+9+ST018_RAM+ST018_TAIL) return false;
    const St018 *d=c->deviceState;
    const uint8_t *p=input+length-ST018_TAIL;
    const uint8_t *event=p-ST018_RAM-9;
    uint64_t cycles, deadline;
    uint32_t phase;
    memcpy(&cycles,input+CYCLES,8);
    memcpy(&deadline,event,8);
    memcpy(&phase,p+32,4);
    unsigned den=denominator(c), num=numerator(c);
    if ((cycles&1) || cycles>UINT64_MAX-1000000 || deadline!=UINT64_MAX || event[8] ||
        phase!=(cycles%den)*num%den || memcmp(p,d->bus.identity,32)) return false;
    St018Bridge b;
    Arm6 a;
    memcpy(&b,p+36,sizeof b);
    memcpy(&a,p+36+sizeof b,sizeof a);
    if (b.reset>1 || b.boot>65536 || b.input>255 || b.reply>255 || (b.status&~0x8du) ||
        b.timer>0xffffff || b.latch>0xffffff || !!b.boot==!!(b.status&128) ||
        (b.reset && b.boot!=65536)) return false;
    return arm6_valid(&a);
}
