import assert from 'node:assert/strict'
import { test } from 'node:test'
import { coralOf } from './coral.ts'

test('san hô: đúng mốc, lớn dần giữa hai mốc và đếm số ngày còn lại', () => {
  assert.deepEqual(coralOf(0), { stage: 0, name: 'Hạt giống', growth: 0, left: 20 })
  assert.equal(coralOf(19).stage, 0)
  assert.deepEqual(coralOf(20), { stage: 1, name: 'Nảy mầm', growth: 0, left: 30 })
  assert.equal(coralOf(35).growth, 0.5)
  assert.equal(coralOf(299).left, 1)
  assert.deepEqual(coralOf(400), { stage: 7, name: 'San hô khổng lồ', growth: 1, left: null })
})
