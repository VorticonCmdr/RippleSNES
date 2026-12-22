import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bindings, gestures } from '../web/gestures.js'
import { matchProfile, pointing } from '../web/pointing.js'
import { fixture, load } from './pointing-fixture.js'
import { cartridge } from './cartridge.js'

function setup(mapping = bindings('B')) {
  const screen = new EventTarget()
  const points = []
  const captures = new Set()
  screen.setPointerCapture = (id) => captures.add(id)
  screen.hasPointerCapture = (id) => captures.has(id)
  screen.releasePointerCapture = (id) => captures.delete(id)
  screen.getBoundingClientRect = () => ({ left: 10, top: 15, width: 256, height: 240 })
  const config = { mapping, display: fixture.display }
  const reset = gestures(
    screen,
    () => config,
    (point) => points.push(point),
  )
  function fire(type, opts = {}) {
    const event = Object.assign(new Event(type, { cancelable: true }), {
      clientX: 90,
      clientY: 75,
      pointerType: 'touch',
      pointerId: 6,
      button: 0,
      isPrimary: false,
      ...opts,
    })
    Object.defineProperty(event, 'timeStamp', { value: opts.ms ?? 0 })
    return screen.dispatchEvent(event)
  }
  return { points, fire, reset, captures }
}

test('tap commits only at release, even with a finger on the pad', () => {
  const { fire, points } = setup()
  fire('pointerdown')
  assert.deepEqual(points, [{ x: 80, y: 120, click: false }])
  fire('pointerup', { clientX: 93, ms: 126 })
  fire('lostpointercapture')
  assert.deepEqual(points[1], { x: 83, y: 120, click: true, button: 'B' })
  assert.equal(points.length, 2)
})

test('drag back, hold, extra screen contact, outside and cancellation cannot fire', () => {
  for (const [type, event] of [
    ['pointermove', { clientX: 120 }],
    ['pointermove', { clientY: 16 }],
    ['pointerdown', { pointerId: 7 }],
    ['pointerup', { clientX: 99 }],
    ['pointerup', { ms: 401 }],
    ['pointerup', { clientX: 9 }],
    ['pointercancel', {}],
    ['lostpointercapture', {}],
  ]) {
    const { fire, points } = setup()
    fire('pointerdown')
    fire(type, event)
    fire('pointerup')
    assert.ok(!points.some((p) => p?.click), type)
    if (type === 'pointercancel' || type === 'lostpointercapture')
      assert.equal(points.at(-1), null)
    if (type === 'pointerdown') assert.equal(points.length, 2)
  }
})

test('reset releases the captured pointer and ignores stale releases', () => {
  const { fire, points, reset, captures } = setup()
  fire('pointerdown')
  assert.equal(captures.size, 1)
  reset()
  fire('pointerup')
  assert.equal(captures.size, 0)
  assert.equal(points.length, 1)
  fire('pointerdown', { pointerId: 7 })
  fire('pointerup', { pointerId: 7 })
  assert.equal(points.at(-1).button, 'B')
})

test('mappings validate each setting, preserve aim-only and suppress only bound mouse actions', () => {
  const saved = bindings('A', { tap: '', left: 'bad', right: 'X', middle: 123, extra: 'B' })
  assert.deepEqual(saved, { tap: '', left: 'A', right: 'X', middle: '' })
  const { fire, points } = setup(saved)
  fire('pointerdown')
  fire('pointerup')
  assert.ok(!points.at(-1).click)
  const mouse = { pointerType: 'mouse', isPrimary: true }
  for (const button of [0, 1, 2]) fire('pointerdown', { ...mouse, button })
  assert.deepEqual(
    points.filter((p) => p.click).map((p) => p.button),
    ['A', 'X'],
  )
  assert.equal(fire('contextmenu', mouse), false)
  assert.equal(fire('auxclick', { ...mouse, button: 1 }), true)
  saved.right = ''
  saved.middle = 'R'
  assert.equal(fire('contextmenu', mouse), true)
  assert.equal(fire('pointerdown', { ...mouse, button: 1 }), false)
  assert.equal(points.at(-1).button, 'R')
})

test('overlapping mapped pulses expire independently and cancel together', () => {
  const profile = matchProfile({ version: 1, profiles: [fixture] }, fixture.sha256)
  const c = load(cartridge())
  c.run_frame(0, 0)
  const masks = []
  const pointer = pointing(
    {
      ...c,
      run_point_frame(...args) {
        masks.push(args[0])
        return c.run_point_frame(...args)
      },
    },
    profile,
  )
  const click = { x: 22, y: 44, click: true }
  pointer.input({ ...click, button: 'X' })
  pointer.run(0, 0)
  pointer.input({ ...click, button: 'B' })
  for (let i = 0; i < 4; i++) pointer.run(0, 0)
  assert.deepEqual(masks, [512, 513, 513, 513, 1])
  pointer.input({ ...click, button: 'A' })
  pointer.input(null)
  pointer.run(0, 0)
  assert.equal(masks.length, 5)
})
