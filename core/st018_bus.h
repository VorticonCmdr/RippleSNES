#ifndef RIPPLE_ST018_BUS_H
#define RIPPLE_ST018_BUS_H
#include <stdbool.h>
#include <stdint.h>

enum { ST018_CODE = 131072, ST018_DATA = 32768, ST018_RAM = 16384 };
typedef struct {
    uint32_t input, reply, status, latch, timer, reset, boot;
} St018Bridge;

typedef struct {
    St018Bridge bridge;
    uint8_t program[ST018_CODE], data[ST018_DATA], identity[32];
    uint8_t ram[ST018_RAM];
} St018Bus;

void st018_bridge_reset(St018Bus *);
void st018_timer(St018Bus *, uint32_t);
uint8_t st018_host(St018Bus *, unsigned address, bool write, uint8_t value);
uint32_t st018_read(St018Bus *, uint32_t address, bool byte, uint32_t fetch);
void st018_write(St018Bus *, uint32_t address, bool byte, uint32_t value);
#endif
