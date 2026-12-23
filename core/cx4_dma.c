// Device-side DMA and execution control. See docs/g57.md.
#include "cx4.h"
#include <stddef.h>

enum { GAP, SHARED, ROM, SRAM };

void cx4_control_state(Cx4Control *m, StateHandler *sh) {
    sh_handleInts(sh, &m->source, &m->target, NULL);
    sh_handleWords(sh, &m->left, NULL);
    sh_handleBytes(sh, &m->wait, &m->data, &m->duration, NULL);
    sh_handleBools(sh, &m->writing, &m->locked, &m->suspended, &m->pending, NULL);
}

static unsigned device(unsigned a) {
    if ((a & 0x408000) == 0x008000) return ROM;
    if ((a & 0xf88000) == 0x700000) return SRAM;
    if ((a & 0x40e000) == 0x006000 && (a & 0xfff) < 3072) return SHARED;
    return GAP;
}

static bool route(const Cx4Control *m) {
    unsigned src = device(m->source), dst = device(m->target);
    return src && dst && dst != ROM && src != dst;
}

bool cx4_dma_valid(const Cx4Control *m) {
    if ((m->source | m->target) > 0xffffff || m->wait > 8) return false;
    if (!m->left) return !(m->wait || m->writing || m->locked);
    if (!route(m)) return m->locked && !m->wait && !m->writing;
    if (m->locked || !m->wait) return false;
    return m->writing ? device(m->target) == SRAM : device(m->source) != SHARED;
}

static void prepare(Cx4 *d) {
    Cx4Control *m = &d->control;
    if (!route(m)) {
        m->locked = true;
        return;
    }
    // Shared RAM can be sampled at the beginning of a cart write.
    m->writing = device(m->source) == SHARED;
    if (m->writing) m->data = d->ram[m->source & 0xfff];
    m->wait = cx4_wait(d, m->writing ? m->target : m->source);
}

void cx4_dma_tick(Cart *c) {
    Cx4 *d = c->deviceState;
    Cx4Control *m = &d->control;
    if (--m->wait) return;
    if (!m->writing) {
        m->data = cx4_private_read(c, m->source);
        if (device(m->target) == SRAM) {
            m->writing = true;
            m->wait = cx4_wait(d, m->target);
            return;
        }
        if (device(m->target) == SHARED) d->ram[m->target & 0xfff] = m->data;
    }
    // Both admitted boards leave the external SRAM socket empty.
    m->source = (m->source + 1) & 0xffffff;
    m->target = (m->target + 1) & 0xffffff;
    m->writing = false;
    if (--m->left) prepare(d);
}

void cx4_stopped(Cart *c) {
    Cx4 *d = c->deviceState;
    if (!d->io[17]) {
        d->control.pending = true;
        cart_irq(c, true);
    }
}

void cx4_control(Cart *c, unsigned port) {
    Cx4 *d = c->deviceState;
    Cx4Control *m = &d->control;
    switch (port) {
        case 0xf47:
            if (d->cpu.running || m->left || d->clock.remaining || d->clock.busWait) return;
            m->source = d->io[0] | d->io[1] << 8 | d->io[2] << 16;
            m->target = d->io[5] | d->io[6] << 8 | d->io[7] << 16;
            m->left = d->io[3] | d->io[4] << 8;
            if (m->left) prepare(d);
            break;
        case 0xf51:
            if (d->io[17]) {
                m->pending = false;
                cart_irq(c, false);
            }
            return;
        case 0xf53:
            // Forced stop and invalid-transfer recovery. Keep completed
            // data, cache validity, register latches and the IRQ source.
            *m = (Cx4Control){.pending = m->pending};
            d->cpu.running = d->rollover = false;
            d->clock = (Cx4Clock){0};
            break;
        case 0xf5d:
            m->duration = 0;
            m->suspended = false;
            break;
        case 0xf5e:
            m->pending = false; // does not release the physical IRQ line
            return;
        default:
            if (port < 0xf55 || port > 0xf5c) return;
            m->suspended = true;
            m->duration = (port - 0xf55) * 32;
            break;
    }
    cx4_wake(c);
}
