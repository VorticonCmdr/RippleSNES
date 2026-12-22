// G18 lab copies only. Never fetch the data byte before DMA and clock work.
#if defined(READ_MAPPED) || defined(READ_GUARD)
// Wasm is little endian. Read the three adjacent flags in one load.
// The fourth byte (channel mask) can be nonzero even with no request.
enum { request_offset = __builtin_offsetof(Dma, dmaState) };
_Static_assert(__BYTE_ORDER__ == __ORDER_LITTLE_ENDIAN__ &&
               __builtin_offsetof(Dma, hdmaInitRequested) == request_offset + 1 &&
               __builtin_offsetof(Dma, hdmaRunRequested) == request_offset + 2 &&
               __builtin_offsetof(Dma, dmaMask) == request_offset + 3, "DMA layout");
#endif

#ifdef READ_MAPPED
// Leave all unusual accesses to G18, including the unmapped cartridge.
static __attribute__((noinline)) uint8_t read_fallback(Snes *s, uint32_t adr) {
    int cycles = snes_getAccessTime(s, adr);
    snes_checkDma(s->dma, cycles);
    snes_cpuCycles(s, cycles);
    return snes_readBus(s, adr);
}
static inline uint8_t trial_read(Snes *s, uint32_t adr) {
    BusPage *p = &s->cart->pages[(adr >> 13) & 2047];
    // Mapped pages always have a fixed 6 or 8 cycle entry per FastROM setting.
    unsigned n = p->cycles[s->fastMem], h = s->hPos;
    Dma *d = s->dma;
    uint32_t flags;
    __builtin_memcpy(&flags, (const unsigned char *)d + request_offset, sizeof flags);
    if (!p->read || (flags & 0xffffff) || h + n > s->clockEvent || 535u - h < n)
        return read_fallback(s, adr);
    if (n == 8) clock_span(s, 8);
    else clock_span(s, 6);
    return s->openBus = p->read[adr & p->mask];
}
#elif defined(READ_SPLIT)
// Force separate Wasm symbols only in the sampling diagnostic.
static __attribute__((noinline)) int read_time(Snes *s, uint32_t adr) {
    return snes_getAccessTime(s, adr);
}
static __attribute__((noinline)) void read_dma(Dma *d, int cycles) {
    snes_checkDma(d, cycles);
}
static __attribute__((noinline)) void read_clock(Snes *s, int cycles) {
    snes_cpuCycles(s, cycles);
}
static __attribute__((noinline)) uint8_t read_data(Snes *s, uint32_t adr) {
    return snes_readBus(s, adr);
}
static inline uint8_t trial_read(Snes *s, uint32_t adr) {
    int cycles = read_time(s, adr);
    read_dma(s->dma, cycles);
    read_clock(s, cycles);
    return read_data(s, adr);
}
#else
static inline uint8_t trial_read(Snes *s, uint32_t adr) {
#ifdef READ_PAGE
    // The cart and page table stay allocated across a bus access.
    BusPage *p = &s->cart->pages[(adr >> 13) & 2047];
#endif
    int cycles = snes_getAccessTime(s, adr);
#ifdef READ_GUARD
    Dma *d = s->dma;
    uint32_t flags;
    __builtin_memcpy(&flags, (const unsigned char *)d + request_offset, sizeof flags);
    if (flags & 0xffffff) dma_handleDma(d, cycles);
#else
    snes_checkDma(s->dma, cycles);
#endif
#ifdef READ_CLOCK
    // Access lengths are 6, 8 or 12. Unsigned subtraction excludes h >= 536.
    unsigned h = s->hPos;
    if (cycles != 12 && h + cycles <= s->clockEvent && 535u - h >= (unsigned)cycles) {
        if (cycles == 8) clock_span(s, 8);
        else clock_span(s, 6);
    } else snes_runCycles(s, cycles);
#else
    snes_cpuCycles(s, cycles);
#endif
#ifdef READ_PAGE
    if (p->read) return s->openBus = p->read[adr & p->mask];
    return s->openBus = snes_rread(s, adr);
#else
    return snes_readBus(s, adr);
#endif
}
#endif
