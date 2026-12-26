import type { RefObject } from 'react'
import type { DraftSaver, DraftStatus } from '../lib/draft-saver'
import { SystemError } from './SystemError'

const TEXT: Partial<Record<DraftStatus, string>> = {
  saving: 'Đang lưu nháp...',
  saved: 'Đã lưu nháp trên máy chủ',
}

/** Dòng trạng thái tự lưu nháp, báo rõ khi nháp chỉ còn nằm trên trình duyệt. */
export function DraftState({
  status,
  error,
  saver,
  draftId,
}: {
  status: DraftStatus
  error: unknown
  saver: RefObject<DraftSaver | null>
  draftId: string
}) {
  if (status === 'conflict') {
    return (
      <div className="system-error" role="alert">
        <p>Bản nháp này vừa được sửa hoặc xóa ở tab hay thiết bị khác, nên phần bạn đang gõ chưa được lưu lên máy chủ.</p>
        <div className="row">
          <button type="button" className="ok" onClick={() => void saver.current?.overwrite()}>
            Giữ bản đang mở
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              saver.current?.finish()
              window.location.reload()
            }}
          >
            Dùng bản trên máy chủ
          </button>
        </div>
      </div>
    )
  }
  if (status === 'local' || status === 'lost') {
    return (
      <div className="stack">
        <p className="draft-warning" role="alert">
          {status === 'local'
            ? 'Máy chủ chưa lưu được nháp. Nội dung mới nhất đang được giữ tạm trên trình duyệt này và sẽ tự gửi lại. Đừng xóa dữ liệu trình duyệt.'
            : 'Chưa lưu được nháp ở đâu cả. Hãy sao chép nội dung ra ngoài trước khi đóng trang.'}
        </p>
        <SystemError error={error} feature="DRAFT_SAVE" draftId={draftId} />
      </div>
    )
  }
  return TEXT[status] ? (
    <p className="muted small" role="status">
      {TEXT[status]}
    </p>
  ) : null
}
