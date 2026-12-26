import { Send, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '../auth/auth-context'
import { api, systemErrorCode } from '../lib/api'
import { IMAGE_ACCEPT } from '../lib/images'
import type { IncidentFeature } from '../lib/incidents'

/** Lỗi nhập liệu chỉ hiện chữ; lỗi hệ thống kèm nút báo admin. */
export function SystemError({
  error,
  feature,
  draftId,
}: {
  error: unknown
  feature: IncidentFeature
  draftId?: string
}) {
  if (!error) return null
  const code = systemErrorCode(error)
  if (!code) {
    return (
      <p className="error" role="alert">
        {(error as Error).message}
      </p>
    )
  }
  // key: lỗi khác thì được báo lại từ đầu
  return <ReportBox key={`${feature}:${code}`} code={code} feature={feature} draftId={draftId} />
}

function ReportBox({ code, feature, draftId }: { code: string; feature: IncidentFeature; draftId?: string }) {
  const { user } = useAuth()
  const [step, setStep] = useState<'closed' | 'open' | 'sending' | 'sent'>('closed')
  const [message, setMessage] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [failed, setFailed] = useState<string | null>(null)

  async function send() {
    const body = new FormData()
    body.append('feature', feature)
    body.append('errorCode', code)
    if (message.trim()) body.append('message', message.trim())
    if (draftId) body.append('draftId', draftId)
    if (file) body.append('file', file)
    setStep('sending')
    setFailed(null)
    try {
      await api<void>('/incidents/reports', { method: 'POST', body })
      setStep('sent')
    } catch (e) {
      setFailed(
        systemErrorCode(e)
          ? 'Chưa gửi được báo lỗi. Kiểm tra mạng rồi bấm gửi lại.'
          : (e as Error).message,
      )
      setStep('open')
    }
  }

  // Không dùng <form>: hộp này có thể nằm trong form soạn bài
  return (
    <div className="system-error" role="alert">
      <p>
        <TriangleAlert size={18} aria-hidden="true" />{' '}
        {code === 'NETWORK'
          ? 'Không kết nối được tới máy chủ, nên thao tác vừa rồi chưa thực hiện được. Hãy kiểm tra mạng rồi thử lại.'
          : 'Hệ thống đang gặp trục trặc, nên thao tác vừa rồi chưa thực hiện được. Lỗi này không phải do bạn nhập sai.'}{' '}
        <span className="muted small">(Mã lỗi: {code})</span>
      </p>
      {/* Admin là người nhận báo lỗi nên không có nút này */}
      {!user || user.role === 'ADMIN' ? null : step === 'sent' ? (
        <p className="notice">Đã gửi báo lỗi vào Hộp thư. Bạn sẽ nhận thông báo khi admin trả lời hoặc khi lỗi được khắc phục.</p>
      ) : step === 'closed' ? (
        <button type="button" className="secondary" onClick={() => setStep('open')}>
          <Send size={16} aria-hidden="true" /> Báo lỗi cho admin
        </button>
      ) : (
        <div className="stack">
          <label>
            Mô tả thêm (không bắt buộc)
            <textarea rows={2} maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} />
          </label>
          <label>
            Ảnh chụp màn hình (không bắt buộc, tối đa 5MB)
            <input
              type="file"
              accept={IMAGE_ACCEPT}
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </label>
          <p className="muted small">Tên bạn, thời gian, chức năng và mã lỗi được gửi kèm tự động. Nội dung bài soạn hay bài làm không được gửi.</p>
          {failed && <p className="error">{failed}</p>}
          <div className="row">
            <button type="button" className="ok" disabled={step === 'sending'} onClick={() => void send()}>
              <Send size={16} aria-hidden="true" /> {step === 'sending' ? 'Đang gửi...' : 'Gửi báo lỗi'}
            </button>
            <button type="button" className="secondary" onClick={() => setStep('closed')}>
              Hủy
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
