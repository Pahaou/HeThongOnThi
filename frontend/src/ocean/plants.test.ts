import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SPRING } from './plants.ts'

test('mỗi loại cây: bị đẩy thì lắc, rồi tắt hẳn trong vòng 2 giây', () => {
  for (const [kind, { k, c, gain }] of Object.entries(SPRING)) {
    let bend = 0
    let speed = gain * 400
    let peak = 0
    let late = 0
    for (let t = 0; t < 3; t += 1 / 60) {
      speed += (-k * bend - c * speed) / 60
      bend += speed / 60
      peak = Math.max(peak, Math.abs(bend))
      if (t > 2) late = Math.max(late, Math.abs(bend))
    }
    assert.ok(peak > 2, `${kind} không lắc`)
    assert.ok(late < peak * 0.05, `${kind} còn lắc sau 2 giây`)
  }
})
