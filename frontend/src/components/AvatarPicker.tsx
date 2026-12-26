import { Camera, Fish, ImageUp, Save, X } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type PointerEvent } from 'react'
import { useAuth } from '../auth/auth-context'
import { api, type User } from '../lib/api'
import { clampOffset, coverSize } from '../lib/crop'
import { MAX_IMAGE_BYTES } from '../lib/images'
import { Avatar, SEA_AVATARS } from './Avatar'

const TYPES = ['image/jpeg', 'image/png', 'image/webp']
const BOX = 240
const OUTPUT = 512

/** Avatar kèm nút máy ảnh: chọn avatar biển hoặc tải ảnh lên rồi cắt vuông. */
export function AvatarPicker() {
  const { user, updateUser } = useAuth()
  const dialog = useRef<HTMLDialogElement>(null)
  const [step, setStep] = useState<'menu' | 'sea' | 'crop'>('menu')
  const [picked, setPicked] = useState('')
  const [url, setUrl] = useState<string | null>(null)
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [zoom, setZoom] = useState(1)
  const [pos, setPos] = useState({ x: 0, y: 0 })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url])
  if (!user) return null

  function open() {
    setStep('menu')
    setPicked(user!.avatar)
    setError(null)
    setUrl(null)
    setImg(null)
    dialog.current?.showModal()
  }

  function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(null)
    if (!TYPES.includes(file.type)) return setError('Chỉ nhận ảnh JPG, PNG hoặc WEBP')
    if (file.size > MAX_IMAGE_BYTES) return setError('Ảnh lớn hơn 5MB. Hãy chọn ảnh nhỏ hơn.')
    setImg(null)
    setZoom(1)
    setPos({ x: 0, y: 0 })
    setUrl(URL.createObjectURL(file))
    setStep('crop')
  }

  const size = img ? coverSize(img.naturalWidth, img.naturalHeight, BOX, zoom) : { w: BOX, h: BOX }
  const x = clampOffset(pos.x, size.w, BOX)
  const y = clampOffset(pos.y, size.h, BOX)
  const move = (dx: number, dy: number) =>
    setPos({ x: clampOffset(x + dx, size.w, BOX), y: clampOffset(y + dy, size.h, BOX) })

  function onDrag(e: PointerEvent) {
    if (e.buttons) move(e.movementX, e.movementY)
  }
  function onKey(e: KeyboardEvent) {
    const step = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[e.key]
    if (!step) return
    e.preventDefault()
    move(step[0], step[1])
  }

  async function save(request: () => Promise<User>) {
    setBusy(true)
    setError(null)
    try {
      updateUser(await request())
      dialog.current?.close()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const saveSea = () =>
    save(() => api<User>('/auth/me', { method: 'PATCH', body: JSON.stringify({ avatar: picked }) }))

  const saveCrop = () =>
    save(async () => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = OUTPUT
      const c = canvas.getContext('2d')!
      const k = OUTPUT / BOX
      // JPEG không có nền trong suốt
      c.fillStyle = '#fff'
      c.fillRect(0, 0, OUTPUT, OUTPUT)
      c.drawImage(img!, (BOX / 2 + x - size.w / 2) * k, (BOX / 2 + y - size.h / 2) * k, size.w * k, size.h * k)
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.9))
      if (!blob) throw new Error('Không cắt được ảnh này. Hãy chọn ảnh khác.')
      const body = new FormData()
      body.append('file', blob, 'avatar.jpg')
      return api<User>('/auth/me/avatar', { method: 'POST', body })
    })

  const fileButton = (label: string) => (
    <label className="button secondary avatar-file">
      <ImageUp size={18} aria-hidden="true" /> {label}
      <input type="file" className="sr-only" accept={TYPES.join()} onChange={onFile} />
    </label>
  )

  return (
    <>
      <span className="avatar-edit">
        <Avatar user={user} large />
        <button type="button" aria-label="Đổi ảnh đại diện" onClick={open}>
          <Camera size={16} aria-hidden="true" />
        </button>
      </span>
      <dialog ref={dialog} className="confirm-dialog avatar-dialog" aria-labelledby="avatar-title">
        <div className="avatar-dialog-head">
          <h2 id="avatar-title">{step === 'crop' ? 'Xem trước và cắt ảnh' : 'Đổi ảnh đại diện'}</h2>
          <button type="button" className="secondary icon-only" aria-label="Đóng" onClick={() => dialog.current?.close()}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {step === 'menu' && (
          <div className="avatar-menu">
            <button type="button" onClick={() => setStep('sea')}>
              <Fish size={18} aria-hidden="true" /> Chọn avatar Vương quốc biển
            </button>
            {fileButton('Tải ảnh từ thiết bị')}
            <small className="muted">Ảnh JPG, PNG hoặc WEBP, tối đa 5MB.</small>
          </div>
        )}

        {step === 'sea' && (
          <div className="avatar-grid" role="group" aria-label="Avatar Vương quốc biển">
            {SEA_AVATARS.map((a) => (
              <button key={a.value} type="button" aria-pressed={picked === a.value} onClick={() => setPicked(a.value)}>
                <Avatar user={{ avatar: a.value, role: user.role }} large />
                {a.name}
              </button>
            ))}
          </div>
        )}

        {step === 'crop' && url && (
          <div className="avatar-crop">
            <div
              className="avatar-crop-box"
              style={{ width: BOX, height: BOX }}
              tabIndex={0}
              role="application"
              aria-label="Khung cắt ảnh: kéo hoặc dùng phím mũi tên để chỉnh vị trí"
              onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
              onPointerMove={onDrag}
              onKeyDown={onKey}
            >
              <img
                src={url}
                alt=""
                draggable={false}
                onLoad={(e) => setImg(e.currentTarget)}
                onError={() => {
                  setError('Không đọc được ảnh này. Hãy chọn ảnh khác.')
                  setStep('menu')
                }}
                style={{ width: size.w, height: size.h, transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px))` }}
              />
            </div>
            <small className="muted">Kéo ảnh để chỉnh vị trí</small>
            <label>
              Phóng to
              <input type="range" min={1} max={3} step={0.05} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
            </label>
          </div>
        )}

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {step !== 'menu' && (
          <div className="confirm-dialog-actions">
            {step === 'crop' ? (
              fileButton('Ảnh khác')
            ) : (
              <button type="button" className="secondary" onClick={() => setStep('menu')}>
                Quay lại
              </button>
            )}
            <button
              type="button"
              className="ok"
              disabled={busy || (step === 'crop' && !img)}
              onClick={() => void (step === 'crop' ? saveCrop() : saveSea())}
            >
              <Save size={18} aria-hidden="true" /> {busy ? 'Đang lưu...' : 'Lưu'}
            </button>
          </div>
        )}
      </dialog>
    </>
  )
}
