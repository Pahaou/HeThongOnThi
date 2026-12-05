// Đánh dấu câu: chỉ ở máy học viên (sessionStorage), không gửi server.
const key = (examId: string) => `hton-flags:${examId}`

export function loadFlags(examId: string): Set<string> {
  try {
    const arr = JSON.parse(sessionStorage.getItem(key(examId)) ?? '[]')
    return new Set(Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [])
  } catch {
    return new Set()
  }
}

export function saveFlags(examId: string, ids: Set<string>): void {
  try {
    sessionStorage.setItem(key(examId), JSON.stringify([...ids]))
  } catch {
    /* không có storage: bỏ qua */
  }
}

export function clearFlags(examId: string): void {
  try {
    sessionStorage.removeItem(key(examId))
  } catch {
    /* không có storage: bỏ qua */
  }
}
