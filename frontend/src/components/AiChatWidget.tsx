import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import Markdown from 'react-markdown'
import { useLocation } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { api, apiStream } from '../lib/api'

interface Turn {
  role: 'user' | 'assistant'
  content: string
}

interface ConversationRef {
  id: string
  title: string
  updatedAt: string
}

/** Trang đang mở có nội dung để hỏi kèm: bài học hoặc lượt ôn tập/thi thử */
function pageContext(pathname: string): { context: object; label: string } | null {
  const lesson = /^\/learn\/[^/]+\/([0-9a-f-]{36})/.exec(pathname)
  if (lesson) return { context: { lessonId: lesson[1] }, label: 'bài học đang xem' }
  const attempt = /^\/practice\/([0-9a-f-]{36})/.exec(pathname)
  if (attempt) return { context: { practiceAttemptId: attempt[1] }, label: 'các câu đã chấm của lượt này' }
  return null
}

const SUGGESTIONS = {
  learner: [
    'Giải thích giúp mình khái niệm đệ quy bằng ví dụ dễ hiểu',
    'Tìm vài tài liệu tiếng Việt để ôn mạng máy tính căn bản',
    'Lập kế hoạch ôn thi 7 ngày cho môn cơ sở dữ liệu',
  ],
  teacher: [
    'Gợi ý dàn ý bài giảng 45 phút về HTML cơ bản',
    'Soạn 5 câu trắc nghiệm về vòng lặp trong Python, kèm đáp án',
    'Tìm tài liệu tham khảo uy tín về thiết kế bài kiểm tra',
  ],
}

/** Nút trợ lý AI nổi ở góc màn hình, dùng cho mọi người đã đăng nhập. */
export function AiChatWidget() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<Turn[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  // null: chưa biết; false: AI chạy trên máy (Ollama), không tra web được
  const [webSearch, setWebSearch] = useState<boolean | null>(null)
  // Hội thoại lưu ở server; null = cuộc trò chuyện mới
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [history, setHistory] = useState<ConversationRef[] | null>(null)
  const [withContext, setWithContext] = useState(true)
  const page = pageContext(pathname)

  // Đổi tài khoản thì xóa hội thoại cũ
  useEffect(() => {
    abortRef.current?.abort()
    setMessages([])
    setConversationId(null)
    setHistory(null)
    setError(null)
  }, [user?.id])

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [messages, open])

  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  useEffect(() => {
    if (!open || webSearch !== null) return
    api<{ webSearch: boolean }>('/ai/status')
      .then((s) => setWebSearch(s.webSearch))
      .catch(() => undefined)
  }, [open, webSearch])

  // Không hiện khi chưa đăng nhập và trong phòng thi (server cũng khóa chat lúc đang thi)
  if (!user || /^\/exams\/[^/]+\/take/.test(pathname)) return null

  async function send(text: string) {
    const question = text.trim()
    if (!question || busy) return
    setMessages((m) => [...m, { role: 'user', content: question }, { role: 'assistant', content: '' }])
    setInput('')
    setError(null)
    setBusy(true)
    const ctrl = new AbortController()
    abortRef.current = ctrl
    try {
      await apiStream(
        '/ai/chat',
        {
          method: 'POST',
          body: JSON.stringify({
            conversationId: conversationId ?? undefined,
            message: question,
            context: withContext && page ? page.context : undefined,
          }),
          signal: ctrl.signal,
        },
        (chunk) =>
          setMessages((m) => {
            const last = m[m.length - 1]
            return [...m.slice(0, -1), { ...last, content: last.content + chunk }]
          }),
        (res) => setConversationId(res.headers.get('X-Conversation-Id')),
      )
      setHistory(null)
    } catch (err) {
      if (!ctrl.signal.aborted) setError((err as Error).message)
    } finally {
      // Bỏ khung trả lời rỗng (lỗi/dừng trước khi có chữ): server từ chối tin nhắn rỗng
      setMessages((m) => (m[m.length - 1]?.content ? m : m.slice(0, -1)))
      setBusy(false)
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    void send(input)
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter gửi, Shift+Enter xuống dòng
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      void send(input)
    }
  }

  function newChat() {
    abortRef.current?.abort()
    setMessages([])
    setConversationId(null)
    setError(null)
    inputRef.current?.focus()
  }

  async function toggleHistory() {
    if (history) return setHistory(null)
    try {
      setHistory(await api<ConversationRef[]>('/ai/chats'))
    } catch (err) {
      setError((err as Error).message)
    }
  }

  async function openConversation(id: string) {
    try {
      const c = await api<{ messages: { role: 'USER' | 'ASSISTANT'; content: string }[] }>(`/ai/chats/${id}`)
      setMessages(c.messages.map((m) => ({ role: m.role === 'USER' ? 'user' : 'assistant', content: m.content })))
      setConversationId(id)
      setHistory(null)
    } catch (err) {
      setError((err as Error).message)
    }
  }

  async function deleteConversation(id: string) {
    if (!confirm('Xóa cuộc trò chuyện này?')) return
    try {
      await api(`/ai/chats/${id}`, { method: 'DELETE' })
      if (id === conversationId) newChat()
      setHistory((h) => h?.filter((c) => c.id !== id) ?? null)
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const suggestions = user.role === 'STUDENT' ? SUGGESTIONS.learner : SUGGESTIONS.teacher

  return (
    <>
      {open && (
        <section
          className="ai-chat"
          role="dialog"
          aria-label="Trợ lý AI"
          onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
        >
          <header className="ai-chat-head">
            <div>
              <strong>Trợ lý AI</strong>
              <span className="muted">
                {webSearch === false ? 'AI chạy trên máy, không tra cứu web' : 'Tra tài liệu · hỏi bài · gợi ý ôn tập'}
              </span>
            </div>
            <button type="button" className="link" onClick={() => void toggleHistory()} aria-expanded={!!history}>
              Lịch sử
            </button>
            <button type="button" className="link" onClick={newChat} disabled={!messages.length && !busy}>
              Mới
            </button>
            <button type="button" className="ai-chat-close" aria-label="Đóng trợ lý AI" onClick={() => setOpen(false)}>
              ✕
            </button>
          </header>

          <div className="ai-chat-list" ref={listRef} aria-busy={busy}>
            {history && (
              <div className="ai-chat-empty">
                <strong>Cuộc trò chuyện đã lưu</strong>
                {history.length === 0 && <p className="muted small">Chưa có cuộc trò chuyện nào.</p>}
                {history.map((c) => (
                  <div key={c.id} className="row tight">
                    <button type="button" className="ai-chat-suggestion grow" onClick={() => void openConversation(c.id)}>
                      {c.title}
                      <span className="muted small"> · {new Date(c.updatedAt).toLocaleDateString('vi-VN')}</span>
                    </button>
                    <button
                      type="button"
                      className="link danger small"
                      aria-label={`Xóa cuộc trò chuyện ${c.title}`}
                      onClick={() => void deleteConversation(c.id)}
                    >
                      Xóa
                    </button>
                  </div>
                ))}
              </div>
            )}
            {!history && messages.length === 0 && (
              <div className="ai-chat-empty">
                <p>
                  Chào {user.fullName}! Mình có thể {webSearch === false ? '' : 'tìm tài liệu trên web, '}giải thích kiến thức
                  {user.role === 'STUDENT' ? ' và gợi ý cách ôn thi.' : ', soạn bài và soạn đề.'}
                </p>
                {suggestions.map((s) => (
                  <button key={s} type="button" className="ai-chat-suggestion" onClick={() => void send(s)}>
                    {s}
                  </button>
                ))}
              </div>
            )}
            {messages.map((m, i) => (
              <div key={i} className={`ai-msg ai-msg-${m.role}`}>
                {m.role === 'user' ? (
                  m.content
                ) : m.content ? (
                  <div className="markdown">
                    <Markdown
                      components={{
                        a: (props) => <a {...props} target="_blank" rel="noopener noreferrer" />,
                      }}
                    >
                      {m.content}
                    </Markdown>
                  </div>
                ) : (
                  <span className="ai-typing" aria-label="AI đang trả lời">
                    <i />
                    <i />
                    <i />
                  </span>
                )}
              </div>
            ))}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
          </div>

          {page && (
            <label className="choice small ai-chat-context">
              <input type="checkbox" checked={withContext} onChange={(e) => setWithContext(e.target.checked)} />
              Hỏi kèm {page.label}
            </label>
          )}
          <form className="ai-chat-form" onSubmit={onSubmit}>
            <textarea
              ref={inputRef}
              rows={2}
              value={input}
              maxLength={8000}
              placeholder="Hỏi bất cứ điều gì… (Enter để gửi)"
              aria-label="Câu hỏi cho trợ lý AI"
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKeyDown}
            />
            {busy ? (
              <button type="button" className="secondary" onClick={() => abortRef.current?.abort()}>
                Dừng
              </button>
            ) : (
              <button type="submit" disabled={!input.trim()}>
                Gửi
              </button>
            )}
          </form>
          <p className="ai-chat-note muted">AI có thể sai, hãy kiểm tra lại với tài liệu chính thức.</p>
        </section>
      )}

      <button
        type="button"
        className="ai-fab"
        aria-expanded={open}
        aria-label={open ? 'Đóng trợ lý AI' : 'Mở trợ lý AI'}
        onClick={() => setOpen((v) => !v)}
      >
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="currentColor">
          <path d="M12 2l1.8 5.2L19 9l-5.2 1.8L12 16l-1.8-5.2L5 9l5.2-1.8L12 2zm7 11l.9 2.6 2.6.9-2.6.9L19 20l-.9-2.6-2.6-.9 2.6-.9L19 13zM5 15l.7 1.8 1.8.7-1.8.7L5 20l-.7-1.8-1.8-.7 1.8-.7L5 15z" />
        </svg>
        <span>{open ? 'Đóng' : 'Hỏi trợ lý AI'}</span>
      </button>
    </>
  )
}
