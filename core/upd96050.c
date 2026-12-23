// NEC µPD96050. Keep instruction and data ROM outside mutable CPU state.
#include "upd96050.h"

void upd_unpack(UpdRom *rom, const uint8_t *program, const uint8_t *data) {
    for (unsigned i = 0; i < UPD_PROGRAM; i++, program += 3)
        rom->program[i] = program[0] | program[1] << 8 | program[2] << 16;
    for (unsigned i = 0; i < UPD_DATA; i++, data += 2)
        rom->data[i] = data[0] | data[1] << 8;
}
