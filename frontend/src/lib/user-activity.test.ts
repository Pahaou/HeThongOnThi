import test from 'node:test'
import assert from 'node:assert/strict'
import { inactiveYears } from './user-activity.ts'

const now = new Date('2026-12-08T00:00:00Z')
const u = (lastActiveAt: string | null, createdAt = '2020-01-01T00:00:00Z') => ({ lastActiveAt, createdAt })

test('364 ngày chưa đủ một năm', () => {
  assert.equal(inactiveYears(u('2025-12-09T00:00:00Z'), now), 0)
})
test('đúng một năm tính là 1', () => {
  assert.equal(inactiveYears(u('2025-12-08T00:00:00Z'), now), 1)
})
test('3 năm 2 tháng tính là 3', () => {
  assert.equal(inactiveYears(u('2023-10-08T00:00:00Z'), now), 3)
})
test('chưa đăng nhập thì tính từ ngày tạo', () => {
  assert.equal(inactiveYears(u(null, '2024-12-08T00:00:00Z'), now), 2)
})
