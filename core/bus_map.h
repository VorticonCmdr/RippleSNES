// Build after cart_load has expanded the ROM. A page never straddles a
// device boundary. Keep the two mixed I/O pages on the original decoder.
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
        } else if (cart->type == 1 && cart->ramSize && addr < 0x8000 &&
                   (bank & 0x7f) >= 0x70) {
            unsigned offset = ((bank & 15) << 15) | addr;
            p->read = cart->ram + (offset & (cart->ramSize - 1));
            p->mask &= cart->ramSize - 1;
            // Pinned cart_writeLorom uses bank > 0xf0, unlike cart_readLorom.
            if (bank != 0xf0) p->write = p->read;
        } else if (low && cart->type != 1 && cart->ramSize) {
            unsigned offset = (bank & 63) << 13;
            p->read = p->write = cart->ram + (offset & (cart->ramSize - 1));
            p->mask &= cart->ramSize - 1;
        } else if (!low) {
            unsigned offset = cart->type == 1
                ? ((bank & 127) << 15) | (addr & 0x7fff)
                : ((bank & 63) << 16) | addr;
            if (cart->type == 3 && bank < 0x80) offset |= 0x400000;
            p->read = cart->rom + (offset & (cart->romSize - 1));
        }
    }
}
