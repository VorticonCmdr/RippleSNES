#include "sdd1_decode.h"

static Sdd1Stream stream;
static unsigned size;
static bool ready;
extern uint8_t *rom_buffer(void);
extern unsigned rom_capacity(void);

static int fetch(void *source, uint32_t i) {
    return i < size ? ((const uint8_t *)source)[i] : -1;
}

int sdd1_start(unsigned n) {
    size = n;
    ready = n <= rom_capacity() - 65536 && sdd1_begin(&stream, fetch, rom_buffer(), 0);
    return ready;
}

int sdd1_pull(unsigned n) {
    if (!ready || n > 65536) return -1;
    uint8_t *src = rom_buffer();
    for (unsigned i = 0; i < n; ++i) {
        int result = sdd1_next(&stream, fetch, src);
        if (result < 0) {
            ready = false;
            return -1;
        }
        src[size+i] = result;
    }
    return stream.next;
}
