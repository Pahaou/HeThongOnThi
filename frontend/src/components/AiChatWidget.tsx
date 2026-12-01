import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import Markdown from 'react-markdown'
import { useLocation } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { api, apiStream } from '../lib/api'

interface Turn {
  role: 'user' | 'assistant'
  content: string
}

// Server nhận tối đa 30 lượt gần nhất
const MAX_TURNS = 30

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

  // Đổi tài khoản thì xóa hội thoại cũ
  useEffect(() => {
    abortRef.current?.abort()
    setMessages([])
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
    const history: Turn[] = [...messages, { role: 'user', content: question }]
    setMessages([...history, { role: 'assistant', content: '' }])
    setInput('')
    setError(null)
    setBusy(true)
    const ctrl = new AbortController()
    abortRef.current = ctrl
    // Cắt lượt cũ, và lượt đầu gửi đi phải là câu hỏi của người dùng
    let sent = history.slice(-MAX_TURNS)
    while (sent[0]?.role === 'assistant') sent = sent.slice(1)
    try {
      await apiStream(
        '/ai/chat',
        { method: 'POST', body: JSON.stringify({ messages: sent }), signal: ctrl.signal },
        (chunk) =>
          setMessages((m) => {
            const last = m[m.length - 1]
            return [...m.slice(0, -1), { ...last, content: last.content + chunk }]
          }),
      )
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
    setError(null)
    inputRef.current?.focus()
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
            <button type="button" className="link" onClick={newChat} disabled={!messages.length && !busy}>
              Cuộc trò chuyện mới
            </button>
            <button type="button" className="ai-chat-close" aria-label="Đóng trợ lý AI" onClick={() => setOpen(false)}>
              ✕
            </button>
          </header>

          <div className="ai-chat-list" ref={listRef} aria-busy={busy}>
            {messages.length === 0 && (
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
