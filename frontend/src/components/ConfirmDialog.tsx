import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'

type Props = {
  open: boolean
  title: string
  message: string
  confirmLabel: string
  onConfirm: () => void
  onCancel: () => void
}

export default function ConfirmDialog({ open, title, message, confirmLabel, onConfirm, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      d.showModal()
      cancelRef.current?.focus()
    } else if (!open && d.open) d.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      className="confirm-dialog"
      aria-labelledby="confirm-dialog-title"
      onCancel={(e) => {
        e.preventDefault() // Esc: để React đóng qua state, không để trình duyệt tự đóng
        onCancel()
      }}
      // Trình duyệt tự đóng bằng đường khác (Esc lần hai không kèm cancel): giữ state khớp
      onClose={() => {
        if (open) onCancel()
      }}>
      <h2 id="confirm-dialog-title">{title}</h2>
      <p>{message}</p>
      <p className="muted small">Bấm «Hủy» để quay lại bài làm</p>
      <div className="confirm-dialog-actions">
        <button ref={cancelRef} type="button" className="secondary" onClick={onCancel}><X size={18} aria-hidden="true" /> Hủy</button>
        <button type="button" onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </dialog>
  )
}
