import test from 'node:test'
import assert from 'node:assert/strict'
import { countUpValue } from './count-up.ts'

test('bắt đầu từ 0 và dừng đúng giá trị cuối', () => {
  assert.equal(countUpValue(8.5, 0), 0)
  assert.equal(countUpValue(8.5, 800), 8.5)
  assert.equal(countUpValue(8.5, 2000), 8.5)
})

test('tăng đơn điệu theo thời gian', () => {
  let prev = -1
  for (let t = 100; t <= 700; t += 100) {
    const v = countUpValue(8.5, t)
    assert.ok(v >= prev, `giảm tại ${t}ms`)
    prev = v
  }
})

test('ease-out: đi nhanh nửa đầu', () => {
  assert.ok(countUpValue(8.5, 400) > 4.25)
})

test('làm tròn 2 chữ số, điểm 0 vẫn là 0', () => {
  const v = countUpValue(7.33, 250)
  assert.equal(v, Math.round(v * 100) / 100)
  assert.equal(countUpValue(0, 300), 0)
})
