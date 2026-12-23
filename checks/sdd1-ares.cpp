// Test harness for the unmodified pinned ares decoder. Supply linear input
// through the same accessor used for mapped ROM. No other ares components.
#include <nall/nall.hpp>
#include <cstdio>
#include <cstdlib>
#include <cstring>
using namespace nall;
using n8 = Natural<8>;
using n16 = Natural<16>;
using n32 = Natural<32>;
static uint8_t data[600000];
static size_t size;
struct SDD1 {
    n8 mmcRead(unsigned i) {
        if (i >= size) std::abort();
        return data[i];
    }
    #include "decompressor.hpp"
} sdd1;
#include "decompressor.cpp"

int main(int argc, char **argv) {
    if (argc != 2) return 1;
    if (!std::strcmp(argv[1], "--batch")) {
        uint32_t n;
        while (std::fread(&n, 4, 1, stdin)) {
            if (n > 65536) return 2;
            size = n * 8 + 16;
            if (std::fread(data, 1, size, stdin) != size) return 3;
            SDD1::Decompressor decoder;
            decoder.init(0);
            for (unsigned i=0; i<n; ++i) std::putchar(decoder.read());
        }
        return 0;
    }
    unsigned n = std::atoi(argv[1]);
    size = std::fread(data, 1, sizeof data, stdin);
    SDD1::Decompressor decoder;
    decoder.init(0);
    for (unsigned i=0; i<n; ++i) std::putchar(decoder.read());
}
