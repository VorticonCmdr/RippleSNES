#ifndef RIPPLE_RTC_TIME_H
#define RIPPLE_RTC_TIME_H
#include <stdint.h>
#include <stdbool.h>

// NTSC 236250000/11 and PAL 21281370 master clocks per second.
// Only the fractional conversion is shared by the two cartridge clocks.
static inline unsigned rtc_rate(bool pal) { return pal ? 21281370u : 236250000u; }
static inline uint32_t rtc_seconds(uint32_t *phase, uint64_t delta, bool pal) {
    unsigned rate = rtc_rate(pal);
    uint64_t ticks = *phase + delta * (pal ? 1 : 11);
    *phase = ticks % rate;
    return ticks / rate;
}
#endif
