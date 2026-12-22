// Run the original switch inside the CPU translation unit. Do not fetch
// past a sampled interrupt or a boundary that runFrame needs to observe.
void cpu_runGroup(Cpu *cpu) {
    Snes *snes = cpu->mem;
    bool blank = snes->inVblank;
    uint32_t frame = snes->frames;
    if (cpu->waiting || cpu->stopped || cpu->resetWanted || cpu->intWanted) {
        cpu_runOpcode(cpu);
        return;
    }
    do {
        cpu_doOpcode(cpu, cpu_readOpcode(cpu));
    } while (!cpu->waiting && !cpu->stopped && !cpu->resetWanted && !cpu->intWanted &&
             snes->inVblank == blank && snes->frames == frame);
}
