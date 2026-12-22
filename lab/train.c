// Collect portable Clang front-end counts using the native profiling runtime.
#include <stdint.h>
#include <stdio.h>

uint8_t *rom_buffer(void);
unsigned rom_capacity(void);
int load_rom(unsigned length);
unsigned run_frame(unsigned, unsigned);
uint8_t *wram(void);

int main(void) {
    for (int i = 0; i < 2; ++i) {
        uint32_t length;
        if (fread(&length, 4, 1, stdin) != 1 || length > rom_capacity() ||
            fread(rom_buffer(), 1, length, stdin) != length || load_rom(length) != i + 1) return 1;
        for (int f = 0; f < 240; ++f) run_frame(f >> 2, f >> 4);
        if (i && !wram()[0]) return 2;
    }
    return 0;
}
