// Stay inside the CPU for up to eight instructions. Always return to
// runFrame for branches, bank/width changes, repeated moves and traps.
static inline bool cpu_endsGroup(uint8_t opcode) {
    switch (opcode) {
        case 0x10: case 0x30: case 0x50: case 0x70: case 0x90: case 0xb0: case 0xd0: case 0xf0:
        case 0x80: case 0x82: case 0x4c: case 0x5c: case 0x6c: case 0x7c: case 0xdc:
        case 0x20: case 0x22: case 0xfc: case 0x60: case 0x6b: case 0x00: case 0x02: case 0x40:
        case 0x28: case 0xc2: case 0xe2: case 0xfb: case 0x44: case 0x54: case 0xcb: case 0xdb:
            return true;
        default: return false;
    }
}

void cpu_runGroup(Cpu *cpu) {
    if (cpu->waiting || cpu->stopped || cpu->resetWanted || cpu->intWanted) {
        cpu_runOpcode(cpu);
        return;
    }
    Snes *snes = cpu->mem;
    bool blank = snes->inVblank;
    uint32_t frame = snes->frames;
#ifdef CPU_BLOCK
    // 128 direct-mapped blocks, populated only as execution reaches each slot.
    Decoded *block = cpu->decoded + ((cpu->pc ^ (cpu->pc >> 7) ^ cpu->k) & 127) * 8;
#endif
    for (unsigned i = 0; i < 8; ++i) {
        uint8_t opcode = cpu_readOpcode(cpu);
#ifdef CPU_BLOCK
        cpu_cached(cpu, block + i, opcode);
#else
        cpu_doOpcode(cpu, opcode);
#endif
        // Interrupt sampling is still inside each original opcode. A bus
        // access may run DMA across an entire frame, even during VBlank.
        if (cpu_endsGroup(opcode) || cpu->intWanted || cpu->resetWanted ||
            snes->inVblank != blank || snes->frames != frame) break;
    }
}
