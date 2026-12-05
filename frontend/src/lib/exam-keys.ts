// Phím tắt phòng thi: logic thuần, không đụng DOM thật (dễ test).

/** 'a'..'h' / 'A'..'H' / '1'..'8' -> 0..7; ngoài số phương án -> null. */
export function optionIndexForKey(key: string, optionCount: number): number | null {
  let idx = -1
  if (/^[a-hA-H]$/.test(key)) idx = key.toLowerCase().charCodeAt(0) - 97
  else if (/^[1-8]$/.test(key)) idx = Number(key) - 1
  return idx >= 0 && idx < optionCount ? idx : null
}

export function nextQuestionIndex(current: number, key: 'ArrowLeft' | 'ArrowRight', total: number): number {
  const next = current + (key === 'ArrowRight' ? 1 : -1)
  return Math.min(Math.max(next, 0), Math.max(total - 1, 0))
}

const TEXT_INPUT_TYPES = new Set(['text', 'search', 'email', 'password'])

export function isTypingTarget(el: Element | null): boolean {
  if (!el) return false
  const tag = el.tagName.toUpperCase()
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true
  if ((el as HTMLElement).isContentEditable) return true
  // input không rõ type mặc định là text
  return tag === 'INPUT' && TEXT_INPUT_TYPES.has(((el as HTMLInputElement).type || 'text').toLowerCase())
}

export function isWarningTime(remainingSec: number): boolean {
  return remainingSec <= 300
}

/** Câu đang xem = thẻ đầu tiên có mép dưới nằm dưới thanh dính; cuộn quá hết thì lấy thẻ cuối; không có thẻ -> -1. */
export function currentByViewport(cardRects: { top: number; bottom: number }[], stickyBottom: number): number {
  if (cardRects.length === 0) return -1
  const i = cardRects.findIndex((r) => r.bottom > stickyBottom)
  return i === -1 ? cardRects.length - 1 : i
}

export function shouldHandleExamKey(s: {
  dialogOpen: boolean // hộp thoại nộp bài đang mở: không đổi đáp án phía sau
  inProgress: boolean
  submitting: boolean
  submitted: boolean
  sessionLost: boolean
  typing: boolean
  modifier: boolean
  repeat: boolean
}): boolean {
  return !s.dialogOpen && s.inProgress && !s.submitting && !s.submitted && !s.sessionLost && !s.typing && !s.modifier && !s.repeat
}

/**
 * Câu hiện tại: câu đang chứa focus nếu nó còn nằm trên màn hình (dưới thanh dính, trên mép dưới),
 * nếu không thì theo khung nhìn. Tránh đổi đáp án câu đã cuộn qua chỉ vì focus còn sót ở đó.
 */
export function pickCurrent(
  focusedIndex: number,
  cardRects: { top: number; bottom: number }[],
  stickyBottom: number,
  viewportHeight: number,
): number {
  const r = cardRects[focusedIndex]
  if (r && r.bottom > stickyBottom && r.top < viewportHeight) return focusedIndex
  return currentByViewport(cardRects, stickyBottom)
}

/** Phím đánh dấu câu: M (F dành cho phương án F khi câu có từ 6 phương án). */
export function isFlagKey(key: string): boolean {
  return key.toLowerCase() === 'm'
}
