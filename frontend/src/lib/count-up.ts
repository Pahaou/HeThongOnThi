/**
 * Giá trị hiển thị khi đếm điểm từ 0 tới `target` sau `elapsedMs`.
 * Đường cong ease-out (quartic) gần với --ease-out trong index.css: nhanh lúc đầu, chậm dần.
 */
export function countUpValue(target: number, elapsedMs: number, durationMs = 800): number {
  if (elapsedMs >= durationMs) return target
  const p = Math.max(0, elapsedMs) / durationMs
  const eased = 1 - (1 - p) ** 4
  return Math.round(target * eased * 100) / 100
}
