// Test-only packet oracle, linked against a separate pinned Snes9x checkout.
// One stdin record corresponds to one command or continuation. Let the
// reference decide how much output is available and when another word is due.
#include "snes9x.h"
#include "memmap.h"
#include <cstdio>
SDSP0 DSP0;
SDSP4 DSP4;
int main() {
    DSP0.boundary = 0xc000;
    DSP4.waiting4command = true;
    for (int n; (n=getchar())!=EOF;) {
        if (!n || n>92 || (n&1)) return 1;
        for (int i=0;i<n;++i) {
            int v=getchar();
            if (v==EOF) return 2;
            DSP4SetByte(v,0x8000+(i&1));
        }
        unsigned out=DSP4.out_count;
        if (out>sizeof DSP4.output || DSP4.half_command) return 3;
        putchar(DSP4.waiting4command ? 0 : DSP4.in_count);
        putchar(out & 255);
        putchar(out >> 8);
        for (unsigned j=0;j<out;++j) putchar(DSP4GetByte(0x8000+(j&1)));
    }
    return ferror(stdin);
}
