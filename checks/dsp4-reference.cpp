// Test-only packet oracle, linked against a separate pinned Snes9x checkout.
// One stdin record corresponds to one command or continuation. Let the
// reference decide how much output is available and when another word is due.
#include "snes9x.h"
#include "memmap.h"
#include <cstdio>
SDSP0 DSP0;
SDSP4 DSP4;
int main(int argc, char **) {
    DSP0.boundary = 0xc000;
    DSP4.waiting4command = true;
    // With --traffic, replay exactly the reads and writes made by
    // RippleSNES, independent of the two systems' frame boundaries.
    if (argc==2) {
        unsigned reads=0, errors=0, op=0;
        for (int tag; (tag=getchar())!=EOF;) {
            int v=getchar();
            if (v==EOF) return 4;
            if (tag&1) {
                if (tag==3) op=v;
                DSP4SetByte(v,0x8000);
            } else {
                int ref=DSP4GetByte(tag==2 ? 0xc000 : 0x8000);
                if (v!=ref && ++errors<=6)
                    printf("read %u command %04x got %02x expected %02x\n",reads,op,v,ref);
                reads++;
            }
        }
        printf("%u reads, %u differences\n",reads,errors);
        return ferror(stdin) || errors;
    }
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
