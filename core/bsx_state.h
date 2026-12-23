// Little-endian Wasm record. The enclosing cart state saves 32 KiB of
// SRAM, the absolute event deadline and IRQ before the device body.
_Static_assert(sizeof(Receiver)==64 && sizeof(Mcc)==4 && sizeof(PackInfo)==68 &&
               sizeof(PackIO)==556,"BS-X state layout");
enum { BSX_TAIL=sizeof(PackInfo)+sizeof(PackIO)+sizeof(Mcc)+sizeof(Receiver)+BSX_ID };
static void state(Cart *c,StateHandler *sh) {
    Bsx *d=c->deviceState;
    sh_handleByteArray(sh,d->psram,BSX_PSRAM);
    if (d->inserted) sh_handleByteArray(sh,d->flash,BSX_SIZE);
    sh_handleByteArray(sh,(uint8_t *)&d->info,sizeof d->info);
    sh_handleByteArray(sh,(uint8_t *)&d->io,sizeof d->io);
    sh_handleByteArray(sh,(uint8_t *)&d->map,sizeof d->map);
    sh_handleByteArray(sh,(uint8_t *)&d->radio,sizeof d->radio);
    sh_handleByteArray(sh,d->identity,BSX_ID);
    if (!sh->saving) {
        invalidate(c);
        d->deadline=c->snes->cartEvent;
    }
}

bool bsx_valid_state(const uint8_t *input,unsigned length,const Cart *c) {
    const Bsx *d=c->deviceState;
    unsigned body=BSX_TAIL+BSX_PSRAM+d->inserted*BSX_SIZE;
    if (length<82+body+9 || memcmp(input+length-BSX_ID,d->identity,BSX_ID)) return false;
    const uint8_t *event=input+length-body-9, *p=input+length-BSX_TAIL;
    uint64_t cycles, deadline;
    memcpy(&cycles,input+74,8);
    memcpy(&deadline,event,8);
    PackInfo info;
    PackIO f;
    Mcc m;
    Receiver radio;
    memcpy(&info,p,sizeof info); p+=sizeof info;
    memcpy(&f,p,sizeof f); p+=sizeof f;
    memcpy(&m,p,sizeof m); p+=sizeof m;
    memcpy(&radio,p,sizeof radio);
    if (event[8] || (cycles&1) || cycles>UINT64_MAX-32*ERASE_CLOCKS ||
        ((m.pending|m.active)&0xc001) || ((m.pending^m.active)&2) ||
        f.mode>EXT_READ || f.page>1 || f.failed>1 || f.count>65535 ||
        f.parity>1 || f.phase>2 || f.first>255 ||
        (f.locks|f.errors|f.busy|info.locked)>65535) return false;
    if (f.busy) {
        if (!d->inserted || f.command || (deadline&1) || deadline<=cycles ||
            deadline-cycles>ERASE_CLOCKS) return false;
    } else if (deadline!=UINT64_MAX) return false;
    switch (f.command) {
    case 0: case 0xe0: break;
    case 0xfb: case 0x0c: if (f.phase>1) return false; break;
    case 0x10: case 0x40: case 0x20: case 0xa7: case 0x77:
    case 0x38: case 0x74: case 0x97: case 0x99:
        if (f.phase) return false;
        break;
    default: return false;
    }
    if (!d->inserted && (f.command || f.mode)) return false;
    if (radio.led>15) return false;
    for(unsigned i=0;i<2;i++) {
        BsStream *s=radio.stream+i;
        if (s->high>63 || s->prefix>1 || s->data>1 || s->packets>2 ||
            (s->flags&~144) || s->index>44 || s->clock>=23) return false;
    }
    return true;
}
