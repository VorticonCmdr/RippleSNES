// Stream the two firmware parts, clocked host operations and final chip RAM
// through stdin. Use independent unpacking and absolute clock conversion.
static uint32_t read_le(unsigned bytes) {
    uint32_t value = 0;
    for (unsigned i=0; i<bytes; i++) {
        int b = getchar();
        if (b == EOF) abort();
        value |= uint32_t(b) << (8*i);
    }
    return value;
}

static int replay() {
    for (auto &op : ref.programROM) op = read_le(3);
    for (auto &v : ref.dataROM) v = read_le(2);
    bool pal = read_le(1);
    uint64_t steps = 0;
    unsigned count = 0;
    for (;;) {
        uint64_t clocks = read_le(4);
        clocks |= uint64_t(read_le(4)) << 32;
        unsigned address = read_le(4), value = read_le(4);
        uint64_t target = clocks * (pal ? 15000000 : 165000000) / (pal ? 21281370 : 236250000);
        if (target < steps || target - steps > 1000000000) return 2;
        while (steps < target) { ref.exec(); steps++; }
        if (!address) break;
        bool shared = (address & 0x780000) == 0x680000;
        if (value & 256) {
            if (shared) ref.writeDP(address,value);
            else if (address & 1) ref.writeSR(value);
            else ref.writeDR(value);
        } else {
            unsigned actual = shared ? ref.readDP(address) : address & 1 ? ref.readSR() : ref.readDR();
            if (value != actual) {
                fprintf(stderr, "Transfer %u at %06x got %02x, reference %02x\n",
                        count, address, value, actual);
                return 1;
            }
        }
        count++;
    }
    for (unsigned i=0;i<4096;i++) {
        if (read_le(1) != ref.readDP(i)) {
            fprintf(stderr, "Final RAM differs at %03x\n",i);
            return 1;
        }
    }
    if (getchar() != EOF) return 2;
    printf("%u transfers and final RAM matched after %llu instructions\n",count,
           (unsigned long long)steps);
    return 0;
}
