import { ArrowLeft, Ban, Check, Eye, Image, MailPlus, RotateCcw, Send } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { Eyebrow } from '../components/Eyebrow'
import { SeaState } from '../components/SeaState'
import { api, fetchBlob, ROLE_LABEL } from '../lib/api'
import { KIND_LABEL, STATUS_LABEL, type Conversation, type ConversationKind, type ConversationList } from '../lib/inbox'
import { formatDateTime, INBOX_CHANGED, useMaintenance, usePolled } from '../lib/incidents'
import { decideDelete, reviewCourse } from '../lib/reviews'
import { AdminIncidents } from './AdminIncidents'

const IMAGE_TYPES = 'image/png,image/jpeg,image/webp,image/gif'
const MAX_IMAGE = 5 * 1024 * 1024
// shortcut: hỏi lại mỗi 8 giây thay cho WebSocket, đủ cho chat hỗ trợ; nhiều người chat cùng lúc thì chuyển sang socket.io
const CHAT_POLL_MS = 8000

/** Hộp thư & Báo cáo: admin xem của mọi người, giảng viên và học viên chỉ xem của mình (server lọc). */
export function InboxPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'
  const { id } = useParams()
  const [params, setParams] = useSearchParams()
  const { maintenance } = useMaintenance(isAdmin)
  const overdue = !!maintenance && new Date(maintenance.expectedEndAt) < new Date()
  const incidents = isAdmin && params.get('tab') === 'su-co'

  return (
    <section className="stack inbox-page">
      <h1>
        <Eyebrow>Chai thư đại dương</Eyebrow>
        {isAdmin ? 'Hộp thư & Báo cáo' : 'Hộp thư'}
      </h1>
      {isAdmin && (
        <nav className="row" aria-label="Phần của hộp thư">
          <Link to="/inbox" className={incidents ? 'button secondary' : 'button'} aria-current={incidents ? undefined : 'page'}>
            Trò chuyện
          </Link>
          <Link to="/inbox?tab=su-co" className={incidents ? 'button' : 'button secondary'} aria-current={incidents ? 'page' : undefined}>
            Sự cố và bảo trì
            {maintenance && <span className={overdue ? 'badge wrong' : 'badge warn'}>{overdue ? 'Quá hạn' : 'Đang bảo trì'}</span>}
          </Link>
        </nav>
      )}
      {incidents ? (
        <AdminIncidents />
      ) : (
        <div className={id ? 'inbox has-chat' : 'inbox'}>
          <List activeId={id} isAdmin={isAdmin} params={params} setParams={setParams} />
          {id === 'new' && !isAdmin ? (
            <NewConversation />
          ) : id ? (
            <Chat key={id} id={id} isAdmin={isAdmin} />
          ) : (
            <p className="muted inbox-empty">Chọn một cuộc trò chuyện để xem.</p>
          )}
        </div>
      )}
    </section>
  )
}

function List({
  activeId,
  isAdmin,
  params,
  setParams,
}: {
  activeId?: string
  isAdmin: boolean
  params: URLSearchParams
  setParams: (p: URLSearchParams, o: { replace: boolean }) => void
}) {
  const page = Number(params.get('page')) || 1
  const { data, refresh } = usePolled<ConversationList>(
    `/inbox?${new URLSearchParams([['page', String(page)], ...[...params].filter(([k, v]) => v && ['kind', 'status', 'role', 'q'].includes(k))])}`,
    CHAT_POLL_MS,
  )
  useEffect(() => {
    const onChange = () => void refresh().catch(() => {})
    window.addEventListener(INBOX_CHANGED, onChange)
    return () => window.removeEventListener(INBOX_CHANGED, onChange)
  }, [refresh])

  function filter(key: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    if (key !== 'page') next.delete('page')
    setParams(next, { replace: true })
  }
  const select = (key: string, label: string, options: Record<string, string>) => (
    <label>
      {label}
      <select value={params.get(key) ?? ''} onChange={(e) => filter(key, e.target.value)}>
        <option value="">Tất cả</option>
        {Object.entries(options).map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  )

  return (
    <div className="inbox-list stack">
      {!isAdmin && (
        <Link className="button" to="/inbox/new">
          <MailPlus size={18} aria-hidden="true" /> Gửi tin cho quản trị viên
        </Link>
      )}
      {isAdmin && (
        <label>
          Tìm theo tên hoặc email
          <input type="search" maxLength={100} defaultValue={params.get('q') ?? ''} onChange={(e) => filter('q', e.target.value.trim())} />
        </label>
      )}
      <div className="inbox-filters">
        {select('kind', 'Loại', KIND_LABEL)}
        {select('status', 'Trạng thái', STATUS_LABEL)}
        {isAdmin && select('role', 'Vai trò', { INSTRUCTOR: ROLE_LABEL.INSTRUCTOR, STUDENT: ROLE_LABEL.STUDENT })}
      </div>
      {!data && <SeaState />}
      {data?.items.length === 0 && <p className="muted">Không có cuộc trò chuyện nào.</p>}
      <ul>
        {data?.items.map((c) => (
          <li key={c.id}>
            <Link
              to={{ pathname: `/inbox/${c.id}`, search: params.toString() }}
              className={['inbox-row', c.id === activeId && 'active', c.unread > 0 && 'unread'].filter(Boolean).join(' ')}
            >
              <span className="inbox-row-top">
                <strong>{isAdmin ? c.user.fullName : c.subject}</strong>
                {c.unread > 0 && (
                  <span className="bell-count static">
                    {c.unread}
                    <span className="sr-only"> tin chưa đọc</span>
                  </span>
                )}
              </span>
              {isAdmin && <span className="small">{c.subject}</span>}
              <span className="muted small inbox-snippet">
                {c.lastMessage && (c.lastMessage.fromAdmin === isAdmin ? 'Bạn: ' : '') + (c.lastMessage.body || 'Đã gửi ảnh')}
              </span>
              <span className="row tight">
                <span className="badge">{KIND_LABEL[c.kind]}</span>
                {isAdmin && <span className="badge">{ROLE_LABEL[c.user.role]}</span>}
                {c.status === 'CLOSED' && <span className="badge ok">Đã xong</span>}
                <span className="muted small">{formatDateTime(c.lastMessageAt)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {data && data.total > data.pageSize && (
        <div className="row">
          <button type="button" className="secondary small" disabled={page === 1} onClick={() => filter('page', String(page - 1))}>
            Mới hơn
          </button>
          <button
            type="button"
            className="secondary small"
            disabled={page * data.pageSize >= data.total}
            onClick={() => filter('page', String(page + 1))}
          >
            Cũ hơn
          </button>
        </div>
      )}
    </div>
  )
}

const imageError = (file: File | undefined) =>
  !file ? null : !IMAGE_TYPES.includes(file.type) || !file.type ? 'Chỉ nhận ảnh PNG, JPG, WEBP hoặc GIF' : file.size > MAX_IMAGE ? 'Ảnh tối đa 5MB' : null

/** Ô soạn tin kèm ảnh; onSend ném lỗi thì giữ nguyên nội dung. */
function Composer({ onSend, label }: { onSend: (form: FormData) => Promise<void>; label: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fileName, setFileName] = useState('')

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const el = e.currentTarget
    const raw = new FormData(el)
    const file = raw.get('file') as File
    if (!file.size) raw.delete('file')
    const problem = !String(raw.get('body')).trim() && !file.size ? 'Nhập nội dung hoặc chọn ảnh' : imageError(file.size ? file : undefined)
    setError(problem)
    if (problem) return
    setBusy(true)
    try {
      await onSend(raw)
      el.reset()
      setFileName('')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="composer" onSubmit={(e) => void submit(e)}>
      <label>
        {label}
        <textarea name="body" rows={3} maxLength={2000} aria-invalid={!!error} />
      </label>
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
      <div className="row">
        <label className="button secondary composer-file">
          <Image size={18} aria-hidden="true" /> {fileName || 'Gửi ảnh (tối đa 5MB)'}
          <input className="sr-only" name="file" type="file" accept={IMAGE_TYPES} onChange={(e) => setFileName(e.target.files?.[0]?.name ?? '')} />
        </label>
        <button type="submit" className="ok" disabled={busy}>
          <Send size={18} aria-hidden="true" /> {busy ? 'Đang gửi...' : 'Gửi'}
        </button>
      </div>
    </form>
  )
}

function NewConversation() {
  const navigate = useNavigate()
  const [kind, setKind] = useState<ConversationKind>('OTHER')
  const [subject, setSubject] = useState('')
  const [missing, setMissing] = useState(false)

  async function send(form: FormData) {
    setMissing(!subject.trim())
    if (!subject.trim()) throw new Error('Nhập tiêu đề trước khi gửi')
    form.set('kind', kind)
    form.set('subject', subject.trim())
    const { id } = await api<{ id: string }>('/inbox', { method: 'POST', body: form })
    window.dispatchEvent(new Event(INBOX_CHANGED))
    void navigate(`/inbox/${id}`, { replace: true })
  }

  return (
    <div className="inbox-chat stack">
      <Link className="inbox-back" to="/inbox">
        <ArrowLeft size={16} aria-hidden="true" /> Danh sách
      </Link>
      <h2>Gửi tin cho quản trị viên</h2>
      <label>
        Loại
        <select value={kind} onChange={(e) => setKind(e.target.value as ConversationKind)}>
          <option value="BUG">{KIND_LABEL.BUG}</option>
          <option value="OTHER">{KIND_LABEL.OTHER}</option>
        </select>
      </label>
      <label>
        Tiêu đề
        <input value={subject} maxLength={200} aria-invalid={missing} onChange={(e) => setSubject(e.target.value)} />
      </label>
      <Composer label="Nội dung" onSend={send} />
    </div>
  )
}

function Chat({ id, isAdmin }: { id: string; isAdmin: boolean }) {
  const [params] = useSearchParams()
  const [chat, setChat] = useState<Conversation | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { data, refresh } = usePolled<Conversation>(`/inbox/${id}`, CHAT_POLL_MS)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!data) return
    setChat(data)
    // Mở là đã đọc: số ở menu và danh sách cập nhật theo
    window.dispatchEvent(new Event(INBOX_CHANGED))
  }, [data])
  // Lần gọi đầu lỗi (không có hoặc không phải của mình) thì báo, các lần hỏi lại sau thì bỏ qua
  useEffect(() => {
    api<Conversation>(`/inbox/${id}`)
      .then(setChat)
      .catch((e: Error) => setError(e.message))
  }, [id])
  const last = chat?.messages[chat.messages.length - 1]?.id
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' })
  }, [last])

  if (!chat) return error ? <SeaState kind="error">{error}</SeaState> : <SeaState />
  const { course } = chat
  const pending = chat.kind === 'PUBLISH_REVIEW' ? course?.pending : null
  const deleting = chat.kind === 'DELETE_REVIEW' && !!course?.deleteRequestedAt

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      await refresh().catch(() => {})
      setBusy(false)
    }
  }
  const decide = (approve: boolean) =>
    run(() => (pending ? reviewCourse(course!.title, course!.id, pending, approve) : decideDelete(course!.title, course!.id, approve)))

  return (
    <div className="inbox-chat stack">
      <Link className="inbox-back" to={{ pathname: '/inbox', search: params.toString() }}>
        <ArrowLeft size={16} aria-hidden="true" /> Danh sách
      </Link>
      <div className="incident-head">
        <div>
          <h2>{chat.subject}</h2>
          <p className="muted small">
            {isAdmin && `${chat.user.fullName} (${ROLE_LABEL[chat.user.role]}, ${chat.user.email}) · `}
            {KIND_LABEL[chat.kind]} · {STATUS_LABEL[chat.status]}
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() =>
              void run(() =>
                api(`/inbox/${id}`, { method: 'PATCH', body: JSON.stringify({ status: chat.status === 'OPEN' ? 'CLOSED' : 'OPEN' }) }),
              )
            }
          >
            {chat.status === 'OPEN' ? <Check size={16} aria-hidden="true" /> : <RotateCcw size={16} aria-hidden="true" />}{' '}
            {chat.status === 'OPEN' ? 'Đánh dấu đã xong' : 'Mở lại'}
          </button>
        )}
      </div>
      {course && (
        <div className="row inbox-review">
          <Link className="button secondary" to={isAdmin ? `/courses/${pending?.slug ?? course.slug}` : `/manage/courses/${pending?.id ?? course.id}`}>
            <Eye size={16} aria-hidden="true" /> {pending ? 'Xem bản chờ duyệt' : 'Xem khóa học'}
          </Link>
          {isAdmin && (pending || deleting) && (
            <>
              <button type="button" className={deleting ? 'danger' : 'ok'} disabled={busy} onClick={() => void decide(true)}>
                <Check size={16} aria-hidden="true" /> {deleting ? 'Duyệt xóa' : 'Duyệt'}
              </button>
              <button type="button" className={deleting ? 'secondary' : 'danger'} disabled={busy} onClick={() => void decide(false)}>
                <Ban size={16} aria-hidden="true" /> Từ chối
              </button>
            </>
          )}
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <ol className="chat-log" aria-live="polite">
        {chat.messages.map((m) => (
          <li key={m.id} className={m.fromAdmin === isAdmin ? 'mine' : undefined}>
            <span className="muted small">
              {m.fromAdmin ? 'Quản trị viên' : chat.user.fullName}, {formatDateTime(m.createdAt)}
            </span>
            {m.body && <p>{m.body}</p>}
            {m.hasImage && <ChatImage id={m.id} />}
          </li>
        ))}
      </ol>
      <div ref={endRef} />
      <Composer
        label="Tin nhắn"
        onSend={async (form) => {
          await api(`/inbox/${id}/messages`, { method: 'POST', body: form })
          await refresh().catch(() => {})
        }}
      />
    </div>
  )
}

/** Ảnh trong chat cần đăng nhập mới tải được nên không dùng thẳng src. */
function ChatImage({ id }: { id: string }) {
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let made: string | undefined
    let gone = false
    fetchBlob(`/inbox/messages/${id}/image`)
      .then((b) => {
        if (gone) return
        made = URL.createObjectURL(b)
        setUrl(made)
      })
      .catch(() => setFailed(true))
    return () => {
      gone = true
      if (made) URL.revokeObjectURL(made)
    }
  }, [id])
  if (failed) return <span className="muted small">Không tải được ảnh</span>
  if (!url) return <span className="muted small">Đang tải ảnh...</span>
  return (
    <a href={url} target="_blank" rel="noreferrer">
      <img src={url} alt="Ảnh gửi kèm tin nhắn" />
    </a>
  )
}
