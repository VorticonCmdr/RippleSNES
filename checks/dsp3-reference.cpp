// Separate test executable. No reference code or data in the player.
// Input is a stream of (tag,value) pairs. Return every read byte.
#include "snes9x.h"
#include "memmap.h"
#include <cstdio>
SDSP0 DSP0;
SDSP3 DSP3;
int main() {
    DSP0.boundary=0xc000;
    DSP3_Reset();
    for (int tag; (tag=getchar())!=EOF;) {
        int v=getchar();
        if (v==EOF) return 1;
        switch (tag) {
            case 0: putchar(DSP3GetByte(0x8000)); break;
            case 1: case 3: DSP3SetByte(v,0x8000); break;
            case 2: putchar(DSP3GetByte(0xc000)); break;
            case 4: DSP3_Reset(); break;
            default: return 2;
        }
    }
    return ferror(stdin);
}
