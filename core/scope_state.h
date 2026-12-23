#ifndef RIPPLE_SCOPE_STATE_H
#define RIPPLE_SCOPE_STATE_H

// SCP1 replaces the second ten-byte mouse record. The original controller
// fields still hold the strobe and the partially shifted 16-bit packet.
static void scope_save(const Scope *g, uint8_t *p) {
    p[0]=g->x;
    p[1]=g->y;
    p[2]=g->held;
    p[3]=g->pending;
    p[4]=g->armed;
    p[5]=g->low;
    memcpy(p+6,&g->next,4);
}

static bool controller_state(Scope *gun, const uint8_t *extra, bool extended) {
    unsigned i=console->input1->stateOffset, j=console->input2->stateOffset;
    if (!i || j!=i+6 || j+6>lake_size || input[i+1]>1 || input[j+1]>1) return false;
    unsigned a=input[i], b=input[j];
    if (a<PAD_DEVICE || a>MOUSE_DEVICE || b<PAD_DEVICE || b>SCOPE_DEVICE) return false;
    if (!extended) return a==PAD_DEVICE && b==PAD_DEVICE;
    if (extra[12]>2 || extra[13]>3) return false;
    if (b!=SCOPE_DEVICE)
        return (a==MOUSE_DEVICE || b==MOUSE_DEVICE) && !memcmp(extra,"MSE1",4) &&
               extra[22]<=2 && extra[23]<=3;
    if (memcmp(extra,"SCP1",4) || input[j+2] || input[j+3]) return false;
    const uint8_t *p=extra+14;
    uint32_t next;
    memcpy(&next,p+6,4);
    if (next && ((next & 0xff00000d)!=0x40000000 || ((next>>16)&255)>=240)) return false;
    if (p[1]>=240 || (p[2]&~0xf2) || (p[3]&~0xd0) || p[4]>1 || p[5]>1 ||
        (p[4] && (p[5] || (p[2]&GUN_MISS)))) return false;
    *gun=(Scope){p[0],p[1],p[2],p[3],p[4],p[5],next};
    return true;
}
#endif
