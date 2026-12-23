// G72. CPU and DMA access a single stream. Count is a wrapping register,
// independent of the SNES DMA length and the decoder's tile position.
#include "spc7110.h"
#include <stddef.h>

static int fetch(void *source, uint32_t offset) {
    return spc7110_data(source,offset);
}

void spc_dcu_fields(Spc7110 *d, StateHandler *sh) {
    SpcStream *s = &d->stream;
    sh_handleByteArray(sh,d->dc,13);
    sh_handleBytes(sh,&d->mode,NULL);
    sh_handleInts(sh,&d->origin,NULL);
    sh_handleLongLongs(sh,&d->decodeDue,NULL);
    sh_handleByteArray(sh,s->context,75);
    sh_handleBytes(sh,&s->bpp,&s->bits,&s->history,&s->pos,NULL);
    sh_handleByteArray(sh,s->tile,32);
    sh_handleWords(sh,&s->range,&s->input,NULL);
    sh_handleInts(sh,&s->next,&s->row,NULL);
    sh_handleLongLongs(sh,&s->pixels,&s->colors,NULL);
}

uint8_t spc_dcu_read(Cart *c, unsigned index) {
    Spc7110 *d = c->deviceState;
    uint8_t *r = d->dc;
    if (index) return r[index];
    spc_set_word(r+9,spc_word(r+9)-1);
    if (!r[12]) return 0;
    return spc_next(&d->stream,fetch,c,(r[11]&1) ? r[7] : 1);
}

void spc_dcu_write(Cart *c, unsigned index, uint8_t value) {
    Spc7110 *d = c->deviceState;
    uint8_t *r = d->dc;
    if (!index || index==8 || index>=12) return;
    r[index] = value;
    if (index==3) r[3] &= 127;
    if (index==11) r[11] &= 3;
    if (index==4) {
        unsigned entry = spc_word(r+1) + (r[3]<<16) + 4*value;
        d->mode = fetch(c,entry)&3;
        d->origin = ((fetch(c,entry+1)&127)<<16) | (fetch(c,entry+2)<<8) | fetch(c,entry+3);
    }
    if (index==6) {
        r[12] = 0;
        d->decodeDue = 0;
        d->stream = (SpcStream){0};
        if (d->mode!=3) {
            unsigned skip = (r[11]&2) ? spc_word(r+5) : 0;
            if (spc_begin(&d->stream,fetch,c,d->origin,d->mode,skip))
                d->decodeDue = c->snes->cycles + 20;
        }
        spc_schedule(c);
    }
}
