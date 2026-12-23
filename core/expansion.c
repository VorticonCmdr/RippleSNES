#ifdef ST018_STAGE
#include "st018.h"
#endif
#ifdef ST011_STAGE
#include "st011.h"
#endif
#ifdef DSP3_STAGE
#include "dsp3.h"
#endif
#ifdef DSP4_STAGE
#include "dsp4.h"
#endif
#ifdef ST010
#include "st010.h"
#endif
#ifdef OBC1
#include "obc1.h"
#endif
#include <stddef.h>
#include "snes.h"
#ifdef DSP2
#include "dsp2.h"
#endif
#ifdef SRTC
#include "srtc.h"
#endif
#ifdef SPC7110
#include "spc7110.h"
#endif
#ifdef SDD1_BOARD
#include "sdd1.h"
#endif
#ifdef CX4_BOARD
#include "cx4.h"
#endif
#ifdef SA1_BOARD
#include "sa1.h"
#endif
#ifdef DSP1_BOARD
#include "dsp1.h"
#endif
#ifdef GSU_BOARD
#include "gsu.h"
#endif

// Only a winning expansion header reaches this registry. Keep unsupported
// boards rejected until a device has its own admission checks and tests.
const CartDevice *cart_device(const uint8_t *header, unsigned offset, unsigned length) {
#ifdef ST018_STAGE
    if (header[0x15] == 0x30 && header[0x16] == 0xf5)
        return st018_board(header, offset, length);
#endif
#ifdef ST011_STAGE
    if (header[0x16] == 0xf6 && header[0x17] == 9)
        return st011_board(header, offset, length);
#endif
#ifdef ST010
    if (header[0x16] == 0xf6)
        return st010_board(header, offset, length);
#endif
#ifdef OBC1
    if (header[0x16] == 0x25)
        return obc1_board(header, offset, length);
#endif
#ifdef SRTC
    if (header[0x16] == 0x55)
        return srtc_board(header, offset, length);
#endif
#ifdef SPC7110
    if (header[0x15] == 0x3a)
        return spc7110_board(header, offset, length);
#endif
#ifdef SDD1_BOARD
    if (header[0x16] == 0x43 || header[0x16] == 0x45)
        return sdd1_board(header, offset, length);
#endif
#ifdef CX4_BOARD
    if (header[0x16] == 0xf3)
        return cx4_board(header, offset, length);
#endif
#ifdef SA1_BOARD
    if (header[0x16] == 0x34 || header[0x16] == 0x35)
        return sa1_board(header, offset, length);
#endif
#ifdef DSP2
    if (header[0x15] == 0x20 && header[0x16] == 5)
        return dsp2_board(header, offset, length);
#endif
#ifdef DSP3_STAGE
    if (header[0x15]==0x30 && header[0x16]==5 && header[0x1a]==0xb2)
        return dsp3_board(header, offset, length);
#endif
#ifdef DSP4_STAGE
    if (header[0x15] == 0x30 && header[0x16] == 3)
        return dsp4_board(header, offset, length);
#endif
#ifdef DSP1_BOARD
    if (header[0x16] == 3 || header[0x16] == 5)
        return dsp1_board(header, offset, length);
#endif
#ifdef GSU_BOARD
    return gsu_board(header, offset, length);
#elif defined(TEST_DEVICE)
    extern const CartDevice *test_device(const uint8_t *, unsigned, unsigned);
    return test_device(header, offset, length);
#else
    return NULL;
#endif
}

// Absolute master clocks. UINT64_MAX disarms the next external event.
// Changing a deadline invalidates the CPU read, WAI and idle horizon.
void cart_schedule(Cart *cart, uint64_t deadline) {
    cart->snes->cartEvent = deadline;
    cart->snes->clockEvent = 0;
}

void cart_irq(Cart *cart, bool asserted) {
    cart->irq = asserted;
    cpu_setIrq(cart->snes->cpu, asserted || cart->snes->inIrq);
}

void cart_sync(Cart *cart) {
    cart->device->sync(cart, cart->snes->cycles);
}
