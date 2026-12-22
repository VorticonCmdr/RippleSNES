// Standalone adapter for an optional local Snes9x checkout. Its command
// emulator has no clock input. Replay identical accesses in timestamp order.
#include "snes9x.h"
#include "memmap.h"
#include <cstdio>

SDSP0 DSP0;
SDSP1 DSP1;

int main() {
    unsigned at, arg;
    char op;
    DSP0.boundary = 0x7000;
    while (std::scanf("%u %c %u", &at, &op, &arg) == 3) {
        if (op == 'R') {
            DSP1 = {};
            DSP1.waiting4command = true;
        } else if (op == 'W') DSP1SetByte(arg, 0x6000);
        else std::printf("%u %c %u\n", at, op, DSP1GetByte(op == 'S' ? 0x7000 : 0x6000));
    }
}
