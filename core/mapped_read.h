// Included in snes.c after the G13 CPU access helpers. The three request
// bytes are adjacent in Wasm memory. The fourth byte is the channel mask,
// which can be nonzero even when no transfer is pending.
#include <stddef.h>

enum { request_offset = offsetof(Dma, dmaState) };
_Static_assert(__BYTE_ORDER__ == __ORDER_LITTLE_ENDIAN__ && sizeof(bool) == 1 &&
               offsetof(Dma, hdmaInitRequested) == request_offset + 1 &&
               offsetof(Dma, hdmaRunRequested) == request_offset + 2 &&
               offsetof(Dma, dmaMask) == request_offset + 3, "Unexpected DMA request layout");

// Retain the full decoder for I/O, an empty cart and all eventful reads.
// DMA may rewrite the requested byte before the CPU can observe it.
static __attribute__((noinline)) uint8_t snes_readFallback(Snes *s, uint32_t adr) {
    int cycles = snes_getAccessTime(s, adr);
    snes_checkDma(s->dma, cycles);
#ifdef SA1_TIMING
    if (s->cart->type == 7) sa1_host(s, adr, cycles, SA1_HOST_READ);
#endif
    snes_cpuCycles(s, cycles);
    return snes_readBus(s, adr);
}

static inline uint8_t snes_readMapped(Snes *s, uint32_t adr) {
    BusPage *p = &s->cart->pages[(adr >> 13) & 2047];
    // bus_map assigns every directly readable page 6 or 8 master cycles.
    unsigned n = p->cycles[s->fastMem], h = s->hPos;
    Dma *d = s->dma;
    uint32_t flags;
    memcpy(&flags, (const unsigned char *)d + request_offset, sizeof flags);

    // Reaching clockEvent leaves that tick for the next access. Refresh
    // must be charged on reaching H=536. The unsigned difference wraps
    // once h >= 536, so the refresh test only fires for h < 536 <= h+n.
    if (!p->read || (flags & 0xffffffu) || h + n > s->clockEvent || 535u - h < n)
        return snes_readFallback(s, adr);
    if (n == 8) clock_span(s, 8);
    else clock_span(s, 6);
    return s->openBus = p->read[adr & p->mask];
}
