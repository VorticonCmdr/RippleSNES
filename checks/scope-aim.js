import test from 'node:test'
import assert from 'node:assert/strict'
import { scopeAim, scopeControls } from '../web/scope.js'
import { mouseInput } from '../web/mouse.js'
test('Aim ignores letterboxing and preserves quick presses', () => {
  const r = { left: 32, top: 100, width: 512, height: 480 }
  const pos = (clientX, clientY) => scopeAim({ clientX, clientY }, r)
  for (const [x, y] of [
    [31, 101],
    [32, 99],
    [544, 101],
    [35, 580],
  ])
    assert.equal(pos(x, y), null)
  assert.deepEqual(pos(543.9, 579.9), { x: 255, y: 239 })
  const input = mouseInput()
  input.input({ port: 2, x: 15, y: 116, buttons: 128 })
  input.input({ port: 2, x: 0, y: 0, buttons: 2 })
  assert.equal(input.frame(2), 0x40740f80)
  assert.equal(input.frame(2), 0x40000002)
})
test('A second finger cannot steal a shot. Cancellation drops pending edges.', () => {
  const screen = new EventTarget()
  Object.assign(screen, {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 256, height: 240 }),
    setPointerCapture() {},
    hasPointerCapture() {
      return false
    },
  })
  const input = mouseInput()
  const elements = {
    scopeKeys: { children: [] },
    sight: { style: {} },
    crosshair: { checked: true },
  }
  globalThis.document = { getElementById: (id) => elements[id] }
  try {
    scopeControls(
      screen,
      () => true,
      (e) => input.input(e),
    )
    const press = (name, pointerId, clientX) =>
      screen.dispatchEvent(
        Object.assign(new Event(name), {
          pointerId,
          clientX,
          clientY: 100,
          pointerType: 'touch',
          buttons: 1,
        }),
      )
    press('pointerdown', 1, 22)
    press('pointerdown', 2, 33)
    assert.equal(input.frame(2), 0x40641680)
    assert.equal(input.frame(2), 0x40641680)
    press('pointercancel', 1, 22)
    assert.equal(input.frame(2), 0x40000002)
    assert.ok(elements.sight.hidden)
  } finally {
    delete globalThis.document
  }
})
