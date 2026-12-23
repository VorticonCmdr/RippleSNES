#ifdef DSP1_ROM_PAGES
#include "dsp1.h"
#endif

// Build after cart_load has expanded the ROM. A page never straddles a
// device boundary. Keep the two mixed I/O pages on the original decoder.
static inline bool bus_lorom(const Cart *cart) {
#ifdef G12_COMPAT
    return cart->type == 1 || cart->type == 4;
#else
    return cart->type == 1;
#endif
}

static void bus_map(Cart *cart) {
    for (unsigned i = 0; i < 2048; ++i) {
        unsigned bank = i >> 3, addr = (i & 7) << 13;
        bool low = (bank & 0x7f) < 0x40 && addr < 0x8000;
        BusPage *p = &cart->pages[i];
        *p = (BusPage){ .mask = 0x1fff, .cycles = {8, low || bank < 0x80 ? 8 : 6} };
        if (bank == 0x7e || bank == 0x7f) {
            p->read = p->write = cart->snes->ram + ((bank & 1) << 16) + addr;
        } else if (low && addr == 0) {
            p->read = p->write = cart->snes->ram;
        } else if (low && addr < 0x6000) {
            // $4000-$41ff takes 12 cycles. Distinguish it at access time.
            p->cycles[0] = p->cycles[1] = addr == 0x4000 ? 0 : 6;
#ifdef CART_DEVICES
        } else if (cart->device) {
#ifdef DSP1_ROM_PAGES
            // DSP-1 has fixed ROM access. clock_span still retires due
            // events before each CPU or DMA sample. Leave SRAM, mixed
            // ports and devices with changing bus grants on the decoder.
            if (cart->type == 6) p->read = dsp1_rom_page(cart, bank, addr);
#endif
#if DSP4_STAGE >= 114
            // Only 00–1f/80–9f high halves are fixed DSP-4 ROM.
            // Port side effects and open bus still use the decoder.
            if (cart->type == 15 && !(bank & 0x60) && addr >= 0x8000)
                p->read = cart->rom + ((bank & 31) << 15) + (addr & 0x7fff);
#endif
#if DSP3_STAGE >= 124
            // Only 00–1f/80–9f high halves. The DSP-3 data and
            // status windows start at bank 20 and must stay timed.
            if (cart->type == 16 && !(bank & 0x60) && addr >= 0x8000)
                p->read = cart->rom + ((bank & 31) << 15) + (addr & 0x7fff);
#endif
#if ST018_STAGE >= 144
            // High halves and full ROM mirrors. Save RAM overrides both
            // halves in 70-7d/f0-ff. Keep the low bridge pages timed.
            if (cart->type==18 && (bank&127)<0x70 && (addr>=0x8000 || (bank&64)))
                p->read=cart->rom+((bank&15)<<15)+(addr&0x7fff);
#endif
#if ST011_STAGE >= 134
            // The DSP observes only the low port and shared RAM windows.
            if (cart->type == 17 && addr >= 0x8000)
                p->read = cart->rom + ((bank & 15) << 15) + (addr & 0x7fff);
#endif
#if ST010 >= 105
            // All ST010 high halves except WRAM (handled above) are
            // immutable LoROM. Keep the low half on the timed decoder.
            if (cart->type == 14 && addr >= 0x8000)
                p->read = cart->rom + ((bank & 31) << 15) + (addr & 0x7fff);
#endif
#if OBC1 >= 98
            // Only high ROM pages are immutable. OBC-1 selectors and
            // the packed table share their 8 KiB page with battery RAM.
            if (cart->type == 13 && !(bank & 0x40) && addr >= 0x8000)
                p->read = cart->rom + ((bank & 63) << 15) + (addr & 0x7fff);
#endif
#if DSP2 >= 89
            // Only 00–1f/80–9f high halves contain fixed DSP-2 ROM.
            // Ports, SRAM and open bus still require the board decoder.
            if (cart->type == 12 && !(bank & 0x60) && addr >= 0x8000)
                p->read = cart->rom + ((bank & 31) << 15) + (addr & 0x7fff);
#endif
#if SRTC >= 82
            // Sharp ExHiROM is immutable after expansion. Leave all low
            // system pages (including SRAM and serial ports) on the bus.
            if (cart->type == 11 && !low) {
                unsigned base = bank & 0x80 ? 0 : 0x400000;
                p->read = cart->rom + base + ((bank & 63) << 16) + addr;
            }
#endif
            continue;
#endif
        } else if (bus_lorom(cart) && cart->ramSize && addr < 0x8000 &&
                   (bank & 0x7f) >= 0x70) {
            unsigned offset = ((bank & 15) << 15) | addr;
            p->read = cart->ram + (offset & (cart->ramSize - 1));
            p->mask &= cart->ramSize - 1;
#ifdef G12_COMPAT
            p->write = p->read;
#else
            // Pinned cart_writeLorom uses bank > 0xf0, unlike cart_readLorom.
            if (bank != 0xf0) p->write = p->read;
#endif
        } else if (low && !bus_lorom(cart) && cart->ramSize) {
            unsigned offset = (bank & 63) << 13;
            p->read = p->write = cart->ram + (offset & (cart->ramSize - 1));
            p->mask &= cart->ramSize - 1;
        } else if (!low) {
            unsigned offset = bus_lorom(cart)
                ? ((bank & 127) << 15) | (addr & 0x7fff)
                : ((bank & 63) << 16) | addr;
            if (cart->type == 3 && bank < 0x80) offset |= 0x400000;
#ifdef G12_COMPAT
            if (cart->type == 4 && bank < 0x80) offset |= 0x400000;
#endif
            p->read = cart->rom + (offset & (cart->romSize - 1));
        }
    }
}
