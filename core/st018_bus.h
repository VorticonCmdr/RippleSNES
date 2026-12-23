#ifndef RIPPLE_ST018_BUS_H
#define RIPPLE_ST018_BUS_H
#include <stdbool.h>
#include <stdint.h>

enum { ST018_CODE = 131072, ST018_DATA = 32768, ST018_RAM = 16384 };
typedef struct {
    uint8_t program[ST018_CODE], data[ST018_DATA], identity[32];
    uint8_t ram[ST018_RAM];
} St018Bus;

uint32_t st018_read(St018Bus *, uint32_t address, bool byte, uint32_t fetch);
void st018_write(St018Bus *, uint32_t address, bool byte, uint32_t value);
#endif
