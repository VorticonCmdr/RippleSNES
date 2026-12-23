#ifndef RIPPLE_EXPANSION_H
#define RIPPLE_EXPANSION_H

// Included by the patched cart.h. Descriptors are immutable. Each Cart
// owns one zero-initialized block of private state and its own shared RAM.
typedef struct {
    uint8_t model;              // board family variant, zero for the original
    uint8_t mapper;             // reserve 1..4 for existing boards
    uint32_t version;           // device state format
    unsigned bytes, ramBytes;
    bool battery;
    void (*reset)(Cart *);
    void (*sync)(Cart *, uint64_t now);
    uint8_t (*read)(Cart *, uint8_t bank, uint16_t address);
    void (*write)(Cart *, uint8_t bank, uint16_t address, uint8_t value);
    void (*state)(Cart *, StateHandler *);
} CartDevice;

#ifdef BSX_STAGE
uint8_t bsx_receive(Cart *,uint8_t);
void bsx_tune(Cart *,uint8_t,uint8_t);
#endif
#ifdef SDD1_BOARD
bool sdd1_duplicate(const uint8_t *rom, unsigned length);
#endif
const CartDevice *cart_device(const uint8_t *header, unsigned offset, unsigned length);
void cart_schedule(Cart *cart, uint64_t deadline);
void cart_irq(Cart *cart, bool asserted);
void cart_sync(Cart *cart);

#endif
