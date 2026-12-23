#include "spc7110_decode.h"

static SpcStream stream;
static unsigned size, stride;
static bool ready;
extern uint8_t *rom_buffer(void);
extern unsigned rom_capacity(void);

static int fetch(void *source, uint32_t i) {
    return i < size ? ((const uint8_t *)source)[i] : -1;
}

int spc_start(unsigned n, unsigned mode, unsigned skip, unsigned step) {
    stride = step;
    size = n;
    ready = n <= rom_capacity() - 65536 && spc_begin(&stream, fetch, rom_buffer(), 0, mode, skip);
    return ready;
}

int spc_pull(unsigned n) {
    if (!ready || n > 65536) return -1;
    uint8_t *src = rom_buffer();
    for (unsigned i = 0; i < n; ++i) {
        int result = spc_next(&stream, fetch, src, stride);
        if (result < 0) {
            ready = false;
            return -1;
        }
        src[size+i] = result;
    }
    return stream.next;
}
