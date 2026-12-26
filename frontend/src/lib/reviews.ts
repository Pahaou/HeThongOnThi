import { api } from './api'
import { askConfirm, askText } from './dialog'

/** Hỏi lý do gửi giảng viên; null khi admin hủy. */
export async function askReason(message: string) {
  const typed = await askText(message)
  if (typed === null) return null
  if (!typed.trim()) throw new Error('Nhập lý do để giảng viên biết cần sửa gì')
  return typed.trim()
}

/** Duyệt hoặc từ chối một bản chờ duyệt; false khi admin hủy. target khác courseId là bản sửa. */
export async function reviewCourse(
  title: string,
  courseId: string,
  target: { id: string; updatedAt: string },
  approve: boolean,
): Promise<boolean> {
  let body: object
  if (approve) {
    const changes = target.id === courseId ? [] : await api<string[]>(`/manage/revisions/${target.id}/changes`)
    const detail = changes.length ? `\n\nThay đổi trong bản sửa:\n- ${changes.join('\n- ')}` : ''
    if (!(await askConfirm(`Duyệt "${title}" cho học viên xem?${detail}`))) return false
    body = { updatedAt: target.updatedAt }
  } else {
    const reason = await askReason(`Lý do từ chối "${title}" (giảng viên sẽ thấy):`)
    if (reason === null) return false
    body = { reason }
  }
  await api(`/manage/courses/${target.id}/${approve ? 'approve' : 'reject'}`, { method: 'POST', body: JSON.stringify(body) })
  return true
}

/** Đồng ý hoặc từ chối yêu cầu xóa khóa; false khi admin hủy. */
export async function decideDelete(title: string, courseId: string, approve: boolean): Promise<boolean> {
  if (approve) {
    if (!(await askConfirm(`Xóa khóa học "${title}"? Khóa học được gỡ khỏi hệ thống với mọi người, kết quả của học viên vẫn được giữ.`)))
      return false
    await api(`/manage/courses/${courseId}`, { method: 'DELETE' })
  } else {
    const reason = await askReason(`Lý do từ chối xóa "${title}" (giảng viên sẽ thấy):`)
    if (reason === null) return false
    await api(`/manage/courses/${courseId}/delete-request/reject`, { method: 'POST', body: JSON.stringify({ reason }) })
  }
  return true
}
