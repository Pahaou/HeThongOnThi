import test from 'node:test'
import assert from 'node:assert/strict'
import { sceneDpr } from './scene-budget.ts'

test('dpr: điện thoại [1,1], máy tính [1,1.5]', () => {
  assert.deepEqual(sceneDpr(true), [1, 1])
  assert.deepEqual(sceneDpr(false), [1, 1.5])
})
