import { useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { CircleHelp, TriangleAlert } from 'lucide-react'

// Thay confirm()/prompt() của trình duyệt bằng hộp thoại giữa màn hình theo giao diện của web.
// Câu bắt đầu bằng các từ này là thao tác khó hoàn tác: tô đỏ nút xác nhận.
const DANGER = /^(Xóa|Đặt lại|Ngưng|Loại|Bỏ|Thay|Gửi yêu cầu xóa)/

type Props = { message: string; input: boolean; onDone: (value: string | null) => void }

function AskDialog({ message, input, onDone }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const danger = !input && DANGER.test(message)

  useEffect(() => {
    ref.current?.showModal()
    // Thao tác nguy hiểm: để sẵn focus ở Hủy cho khỏi lỡ tay bấm Enter
    if (input) textRef.current?.focus()
    else if (danger) cancelRef.current?.focus()
  }, [input, danger])

  const Icon = danger ? TriangleAlert : CircleHelp
  return (
    <dialog
      ref={ref}
      className={`confirm-dialog ask-dialog${danger ? ' danger' : ''}`}
      aria-labelledby="ask-dialog-msg"
      onCancel={(e) => {
        e.preventDefault()
        onDone(null)
      }}
      onClick={(e) => e.target === ref.current && onDone(null)}>
      <span className="ask-dialog-icon" aria-hidden="true">
        <Icon size={34} />
      </span>
      <p id="ask-dialog-msg">{message}</p>
      {input && <textarea ref={textRef} rows={3} maxLength={500} aria-label={message} />}
      <div className="confirm-dialog-actions">
        <button ref={cancelRef} type="button" className="secondary" onClick={() => onDone(null)}>
          Hủy
        </button>
        <button
          type="button"
          className={danger ? 'danger' : 'ok'}
          onClick={() => onDone(input ? (textRef.current?.value ?? '') : '')}>
          {danger ? 'Đồng ý' : 'OK'}
        </button>
      </div>
    </dialog>
  )
}

function ask(message: string, input: boolean): Promise<string | null> {
  return new Promise((resolve) => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const done = (value: string | null) => {
      root.unmount()
      host.remove()
      resolve(value)
    }
    root.render(<AskDialog message={message} input={input} onDone={done} />)
  })
}

/** Như confirm(): true khi người dùng bấm đồng ý. */
export const askConfirm = async (message: string) => (await ask(message, false)) !== null

/** Như prompt(): chuỗi đã nhập, hoặc null khi hủy. */
export const askText = (message: string) => ask(message, true)
