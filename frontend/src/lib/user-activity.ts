import type { User } from './api'

/** Số năm trọn kể từ lần hoạt động cuối (hoặc ngày tạo nếu chưa đăng nhập lần nào). */
export function inactiveYears(user: Pick<User, 'lastActiveAt' | 'createdAt'>, now: Date): number {
  const since = new Date(user.lastActiveAt ?? user.createdAt)
  let years = now.getUTCFullYear() - since.getUTCFullYear()
  // Chưa tới ngày kỷ niệm trong năm nay thì chưa đủ năm
  const anniversary = new Date(since)
  anniversary.setUTCFullYear(since.getUTCFullYear() + years)
  if (anniversary > now) years -= 1
  return Math.max(0, years)
}
