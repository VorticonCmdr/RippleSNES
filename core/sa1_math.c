// G47. See docs/g47.md for measured division cases and provisional timing.
#include "sa1.h"
#include <stddef.h>

#define MASK40 ((UINT64_C(1) << 40) - 1)
#define SIGN40 (UINT64_C(1) << 39)

static int32_t signed_word(uint16_t word) {
    return (int32_t)(word ^ 0x8000) - 0x8000;
}

static void start_math(Sa1Math *m, uint64_t at) {
    int32_t a = signed_word(m->a);
    m->pendingOverflow = 0;
    if (m->mode == 1) {
        // Hardware tests give a quotient truncated toward zero and a
        // magnitude remainder. Promote before negating the minimum input.
        uint32_t magnitude = a < 0 ? -a : a;
        uint32_t q = m->b ? magnitude / m->b : 0xffff;
        uint32_t r = m->b ? magnitude % m->b : magnitude;
        m->pending = (r << 16) | (uint16_t)(a < 0 ? 0u - q : q);
        m->a = 0;
    } else {
        int32_t product = a * signed_word(m->b);
        int64_t total = product;
        if (m->mode & 2) {
            // Sign-extend the wrapped accumulator without shifting a signed value.
            total += (int64_t)(m->result ^ SIGN40) - (int64_t)SIGN40;
            if (total < -(int64_t)SIGN40 || total >= (int64_t)SIGN40) m->pendingOverflow = 0x80;
        }
        m->pending = (uint64_t)total & MASK40;
    }
    m->b = 0;
    m->done = at + (m->mode & 2 ? 12 : 10);
}

static void advance(Sa1Math *m, uint64_t at) {
    unsigned width = m->shift & 15;
    m->cursor = (m->cursor + (width ? width : 16)) & 0x7ffffff;
    m->ready = at + 4;
}

static uint8_t stream_byte(const Cart *c, uint32_t address) {
    // Decode each byte through the cartridge ROM map. Never recurse
    // through the CPU bus for a cursor pointing at an I/O register.
    uint8_t bank = address >> 16;
    uint16_t a = address;
    if (bank >= 0xc0 || (!(bank & 0x40) && a >= 0x8000))
        return sa1_rom_read(c, bank, a);
    return 0xff;
}

void sa1_math_finish(Cart *c, uint64_t at) {
    Sa1 *d = c->deviceState;
    Sa1Math *m = &d->math;
    if (m->done == at) {
        m->done = 0;
        m->result = m->pending;
        m->overflow = m->pendingOverflow;
    }
    if (m->ready == at) {
        m->ready = 0;
        unsigned a = m->cursor >> 3;
        uint32_t data = stream_byte(c, a) | (stream_byte(c, a + 1) << 8);
        if (m->cursor & 7) data |= stream_byte(c, a + 2) << 16;
        m->window = data >> (m->cursor & 7);
    }
}

uint8_t sa1_math_read(Cart *c, unsigned a) {
    Sa1 *d = c->deviceState;
    Sa1Math *m = &d->math;
    if (a <= 0x230a) return m->result >> ((a - 0x2306) * 8);
    if (a == 0x230b) return m->overflow;
    if (a == 0x230c) return m->window;
    uint8_t value = m->window >> 8;
    if (m->shift & 0x80) {
        advance(m, sa1_access_time(c, d));
        sa1_reschedule(c);
    }
    return value;
}

void sa1_math_write(Cart *c, unsigned a, uint8_t v) {
    Sa1 *d = c->deviceState;
    Sa1Math *m = &d->math;
    uint64_t at = sa1_access_time(c, d);
    switch (a) {
        case 0x2250:
            m->mode = v & 3;
            if (v & 2) {
                m->done = m->result = 0;
                m->overflow = 0;
            }
            break;
        case 0x2251: m->a = (m->a & 0xff00) | v; return;
        case 0x2252: m->a = (m->a & 255) | (v << 8); return;
        case 0x2253: m->b = (m->b & 0xff00) | v; return;
        case 0x2254:
            m->b = (m->b & 255) | (v << 8);
            start_math(m, at);
            break;
        case 0x2258:
            m->shift = v & 0x8f;
            advance(m, at);
            break;
        case 0x2259: m->address = (m->address & 0xffff00) | v; return;
        case 0x225a: m->address = (m->address & 0xff00ff) | (v << 8); return;
        case 0x225b:
            m->address = (m->address & 0xffff) | (v << 16);
            m->cursor = m->address << 3;
            m->ready = at + 4;
            break;
    }
    sa1_reschedule(c);
}

void sa1_math_state(Cart *c, StateHandler *sh) {
    Sa1 *d = c->deviceState;
    Sa1Math *m = &d->math;
    sh_handleLongLongs(sh, &m->done, &m->ready, &m->result, &m->pending, NULL);
    sh_handleInts(sh, &m->address, &m->cursor, NULL);
    sh_handleWords(sh, &m->a, &m->b, &m->window, NULL);
    sh_handleBytes(sh, &m->mode, &m->overflow, &m->pendingOverflow, &m->shift, NULL);
    if (!sh->saving) {
        uint64_t now = c->snes->cycles;
        if (m->done <= now || m->done - now > 12) m->done = 0;
        if (m->ready <= now || m->ready - now > 4) m->ready = 0;
        m->result &= MASK40;
        m->pending &= MASK40;
        m->cursor &= 0x7ffffff;
        c->snes->cartEvent = sa1_deadline(d);
    }
}
