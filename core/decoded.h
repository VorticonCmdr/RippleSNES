// Specialize the addressing and operation handler, never the operand.
// The timed opcode fetch has already incremented PC, possibly wrapping it.
static inline void cpu_cached(Cpu *cpu, Decoded *slot, uint8_t opcode) {
    unsigned address = (cpu->k << 16) | (uint16_t)(cpu->pc - 1);
    unsigned mode = cpu_mode(cpu);
    if (!slot->execute || slot->address != address || slot->opcode != opcode || slot->mode != mode) {
        *slot = (Decoded){address, mode, opcode, handlers[mode][opcode]};
    }
    slot->execute(cpu);
}
