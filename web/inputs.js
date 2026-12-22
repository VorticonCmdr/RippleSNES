export const keyboards = [
  [
    'KeyZ',
    'KeyA',
    'ShiftRight',
    'Enter',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'KeyX',
    'KeyS',
    'KeyD',
    'KeyC',
  ],
  ['KeyV', 'KeyF', 'Digit1', 'Digit2', 'KeyI', 'Comma', 'KeyU', 'KeyO', 'KeyB', 'KeyG', 'KeyH', 'Slash'],
]
export const groups = [
  ['D-pad', 6, 4, 5, 7],
  ['A', 8],
  ['B', 0],
  ['X', 9],
  ['Y', 1],
  ['L / R', 10, 11],
  ['Select', 2],
  ['Start', 3],
]
export function keyName(code) {
  const special = {
    ShiftRight: 'R Shift',
    ArrowLeft: '←',
    ArrowRight: '→',
    ArrowUp: '↑',
    ArrowDown: '↓',
    Comma: ',',
    Slash: '/',
  }
  return special[code] || code.replace(/^(Key|Digit)/, '')
}
export function gamepad(pad) {
  if (!pad || pad.mapping !== 'standard') return 0
  // Standard Gamepad face buttons are ordered bottom, right, left, top.
  const buttons = [0, 2, 8, 9, 12, 13, 14, 15, 1, 3, 4, 5]
  let bits = buttons.reduce((mask, b, i) => mask | (pad.buttons[b]?.pressed ? 1 << i : 0), 0)
  const [x, y] = pad.axes
  if (x < -0.5) bits |= 64
  if (x > 0.5) bits |= 128
  if (y < -0.5) bits |= 16
  if (y > 0.5) bits |= 32
  return bits
}
