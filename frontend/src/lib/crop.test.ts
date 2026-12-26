import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clampOffset, coverSize } from './crop.ts'

test('ảnh luôn phủ kín khung cắt', () => {
  assert.deepEqual(coverSize(400, 200, 100, 1), { w: 200, h: 100 })
  assert.deepEqual(coverSize(200, 400, 100, 2), { w: 200, h: 400 })
  assert.equal(clampOffset(80, 200, 100), 50)
  assert.equal(clampOffset(-80, 200, 100), -50)
  assert.equal(Math.abs(clampOffset(10, 100, 100)), 0)
})
