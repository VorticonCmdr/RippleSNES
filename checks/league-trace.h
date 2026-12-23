#ifndef LEAGUE_TRACE_H
#define LEAGUE_TRACE_H
#include <stdint.h>

// Test-only. Each write to $4801..$480b or decoded byte is two bytes.
typedef struct {
    uint32_t size, overflow, reserved[6];
    uint8_t data[262144];
} LeagueTrace;
#ifdef __cplusplus
extern LeagueTrace league;
#else
static LeagueTrace league;
#endif

static inline uint8_t league_sample(unsigned index, uint8_t value) {
    if (league.size==sizeof league.data) league.overflow=1;
    else {
        league.data[league.size++]=index;
        league.data[league.size++]=value;
    }
    return value;
}
#endif
