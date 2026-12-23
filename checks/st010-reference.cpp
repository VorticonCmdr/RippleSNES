// Test-only frontend for the separately checked out Snes9x sources.
#include "snes9x.h"
#include "memmap.h"
#include "seta.h"
#include <cstdio>

CMemory Memory;
SST010 ST010;
int main() {
    alignas(8) uint8 ram[4096];
    Memory.SRAM = ram;
    Memory.SRAMMask = sizeof ram - 1;
    S9xSetST010(0x600000, 0);
    while (fread(ram, 1, sizeof ram, stdin) == sizeof ram) {
        uint8 op = ram[4095], shadow = ram[32];
        if (op < 1 || op > 8 || (op == 2 && (ram[36] > 32 || ram[37]))) return 1;
        S9xSetST010(0x680020, op);
        S9xSetST010(0x680021, 128);
        ram[32] = shadow; // G100 keeps the command register separate.
        if (S9xGetST010(0x680021) || fwrite(ram, 1, sizeof ram, stdout) != sizeof ram) return 1;
    }
    return ferror(stdin);
}
