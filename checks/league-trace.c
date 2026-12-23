#include "spc7110.h"
#include "league-trace.h"

LeagueTrace *league_trace(void) { return &league; }

uint8_t __real_spc_dcu_read(Cart *, unsigned);
uint8_t __wrap_spc_dcu_read(Cart *c, unsigned index) {
    uint8_t value=__real_spc_dcu_read(c,index);
    return index ? value : league_sample(0,value);
}

void __real_spc_dcu_write(Cart *, unsigned, uint8_t);
void __wrap_spc_dcu_write(Cart *c, unsigned index, uint8_t value) {
    if (index && index<=11) league_sample(index,value);
    __real_spc_dcu_write(c,index,value);
}
