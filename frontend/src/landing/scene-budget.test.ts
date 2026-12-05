import test from 'node:test'
import assert from 'node:assert/strict'
import { particleCount, sceneDpr } from './scene-budget.ts'

test('reduced motion hoặc máy yếu: không có hạt', () => {
  assert.equal(particleCount({ reducedMotion: true, mobile: false }), 0)
  assert.equal(particleCount({ reducedMotion: false, cores: 4, mobile: false }), 0)
  assert.equal(particleCount({ reducedMotion: false, memoryGb: 4, mobile: false }), 0)
})

test('điện thoại 400 hạt, máy tính 1500 hạt', () => {
  assert.equal(particleCount({ reducedMotion: false, cores: 8, memoryGb: 8, mobile: true }), 400)
  assert.equal(particleCount({ reducedMotion: false, cores: 8, memoryGb: 8, mobile: false }), 1500)
})

test('không biết cấu hình máy thì không coi là máy yếu', () => {
  assert.equal(particleCount({ reducedMotion: false, mobile: false }), 1500)
})

test('dpr: điện thoại [1,1], máy tính [1,1.5]', () => {
  assert.deepEqual(sceneDpr(true), [1, 1])
  assert.deepEqual(sceneDpr(false), [1, 1.5])
})
