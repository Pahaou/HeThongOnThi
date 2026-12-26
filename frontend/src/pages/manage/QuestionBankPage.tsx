import { TitleIcon } from '../../components/TitleIcon'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { api, ApiError } from '../../lib/api'
import { MarkdownContent } from '../../components/MarkdownContent'
import type { ManageCourse } from '../../lib/courses'
import {
  DIFFICULTY_LABEL,
  LETTERS,
  REVIEW_FLAG_LABEL,
  SOURCE_LABEL,
  TYPE_LABEL,
  type Question,
  type QuestionInput,
  type QuestionList,
  type QuestionStatus,
  type Topic,
} from '../../lib/questions'
import { AiGeneratePanel } from './AiGeneratePanel'
import { ImportPanel } from './ImportPanel'
import { QuestionForm } from './QuestionForm'
import { ArrowLeft, Ban, Check, CheckCheck, ChevronLeft, ChevronRight, ClipboardList, FileSpreadsheet, ListChecks, Pencil, Plus, Search, Sparkles, Trash, TriangleAlert } from 'lucide-react'
import { askConfirm } from '../../lib/dialog'

export function QuestionBankPage() {
  const { id: courseId = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const [course, setCourse] = useState<ManageCourse | null>(null)
  const [topics, setTopics] = useState<Topic[]>([])
  const [list, setList] = useState<QuestionList | null>(null)
  const [error, setError] = useState<string | null>(null)
  // 'new' khi đang thêm câu, hoặc id câu đang sửa
  const [editing, setEditing] = useState<string | null>(null)
  const [showImport, setShowImport] = useState(false)
  const [showAi, setShowAi] = useState(false)
  const [reviewing, setReviewing] = useState(false)
  const [filling, setFilling] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  // Câu chờ duyệt đang được chọn để duyệt/loại hàng loạt
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [bulkBusy, setBulkBusy] = useState(false)

  const topicId = params.get('topic') ?? ''
  const type = params.get('type') ?? ''
  const difficulty = params.get('difficulty') ?? ''
  const q = params.get('q') ?? ''
  const status = params.get('status') ?? ''
  const flag = params.get('flag') ?? ''
  const page = Math.max(1, Number(params.get('page')) || 1)

  function setFilter(key: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    // Đổi bộ lọc thì quay về trang 1
    if (key !== 'page') next.delete('page')
    setParams(next)
  }

  const loadTopics = useCallback(
    () =>
      api<Topic[]>(`/manage/courses/${courseId}/topics`)
        .then(setTopics)
        .catch((e: Error) => setError(e.message)),
    [courseId],
  )

  const loadQuestions = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page) })
    if (topicId) qs.set('topicId', topicId)
    if (type) qs.set('type', type)
    if (difficulty) qs.set('difficulty', difficulty)
    if (q) qs.set('q', q)
    if (status) qs.set('status', status)
    if (flag) qs.set('flag', flag)
    return api<QuestionList>(`/manage/courses/${courseId}/questions?${qs}`)
      .then(setList)
      .catch((e: Error) => setError(e.message))
  }, [courseId, topicId, type, difficulty, q, status, flag, page])

  useEffect(() => {
    api<ManageCourse>(`/manage/courses/${courseId}`)
      .then(setCourse)
      .catch((e: Error) => setError(e.message))
    void loadTopics()
  }, [courseId, loadTopics])

  useEffect(() => {
    void loadQuestions()
    // Đổi bộ lọc/trang thì bỏ chọn, tránh duyệt nhầm câu không còn nhìn thấy
    setSelected(new Set())
  }, [loadQuestions])

  const reloadAll = () => Promise.all([loadTopics(), loadQuestions()])

  async function addTopic(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const formEl = e.currentTarget
    const name = String(new FormData(formEl).get('name')).trim()
    if (!name) return
    setError(null)
    try {
      await api(`/manage/courses/${courseId}/topics`, { method: 'POST', body: JSON.stringify({ name }) })
      formEl.reset()
      await loadTopics()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  async function renameTopic(t: Topic) {
    const name = prompt('Tên chủ đề', t.name)?.trim()
    if (!name || name === t.name) return
    try {
      await api(`/manage/topics/${t.id}`, { method: 'PATCH', body: JSON.stringify({ name }) })
      await reloadAll()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  async function deleteTopic(t: Topic) {
    if (!await askConfirm(`Xóa chủ đề "${t.name}"?`)) return
    try {
      await api(`/manage/topics/${t.id}`, { method: 'DELETE' })
      if (topicId === t.id) setFilter('topic', '')
      await loadTopics()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  async function saveQuestion(input: QuestionInput, id?: string) {
    await api(id ? `/manage/questions/${id}` : `/manage/courses/${courseId}/questions`, {
      method: id ? 'PATCH' : 'POST',
      body: JSON.stringify(input),
    })
    setEditing(null)
    await reloadAll()
  }

  /** AI rà soát tối đa 20 câu chờ duyệt / nhập từ Excel chưa rà; chỉ gắn cờ cảnh báo */
  async function aiReview() {
    setReviewing(true)
    setError(null)
    setNotice(null)
    try {
      const [r, status] = await Promise.all([
        api<{ reviewed: number; flagged: number; rejected: number }>(
          `/manage/courses/${courseId}/ai/review-questions`,
          { method: 'POST', body: JSON.stringify({}) },
        ),
        api<{ webSearch: boolean }>('/ai/status').catch(() => null),
      ])
      setNotice(
        r.reviewed === 0
          ? 'Không còn câu chờ duyệt hay câu nhập từ Excel nào chưa được rà.'
          : `AI đã rà ${r.reviewed} câu, ${r.flagged} câu có cảnh báo.` +
              (r.rejected ? ` Bỏ ${r.rejected} kết quả AI trả sai định dạng.` : '') +
              ' Cảnh báo chỉ để tham khảo, bạn vẫn quyết định duyệt hay không.' +
              // Đo thực tế trên qwen2.5:3b: báo nhầm nhiều câu đúng (docs/hieu-nang.md)
              (status?.webSearch === false
                ? ' AI đang chạy trên máy (model nhỏ): kết quả rà soát kém tin cậy, hay báo nhầm câu đúng.'
                : ''),
      )
      if (r.flagged > 0) setFilter('flag', 'ANY')
      else await loadQuestions()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setReviewing(false)
    }
  }

  function toggle(id: string) {
    setSelected((cur) => {
      const next = new Set(cur)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function bulk(action: 'APPROVE' | 'REJECT') {
    if (action === 'REJECT' && !await askConfirm(`Loại ${selected.size} câu (chuyển vào lưu trữ)?`)) return
    setBulkBusy(true)
    setError(null)
    setNotice(null)
    try {
      const r = await api<{ updated: number; notDraft: number; invalid: { id: string; content: string }[] }>(
        `/manage/courses/${courseId}/questions/bulk`,
        { method: 'POST', body: JSON.stringify({ ids: [...selected], action }) },
      )
      setNotice(
        `${action === 'APPROVE' ? 'Đã duyệt' : 'Đã loại'} ${r.updated} câu.` +
          (r.invalid.length
            ? ` ${r.invalid.length} câu chưa hợp lệ, cần sửa trước khi duyệt: ${r.invalid.map((q) => `"${q.content.slice(0, 40)}"`).join(', ')}.`
            : ''),
      )
      setSelected(new Set(r.invalid.map((q) => q.id)))
      await reloadAll()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBulkBusy(false)
    }
  }

  /** AI viết giải thích cho tối đa 10 câu còn thiếu; chỉ là đề xuất */
  async function aiFill() {
    setFilling(true)
    setError(null)
    setNotice(null)
    try {
      const r = await api<{ suggested: number; rejected: number }>(
        `/manage/courses/${courseId}/ai/fill-explanations`,
        { method: 'POST', body: JSON.stringify({}) },
      )
      setNotice(
        r.suggested === 0
          ? 'Không còn câu nào thiếu giải thích (hoặc đang chờ bạn xem đề xuất).'
          : `AI đã đề xuất giải thích cho ${r.suggested} câu. Xem từng câu rồi bấm "Dùng" hoặc "Bỏ".` +
              (r.rejected ? ` Bỏ ${r.rejected} kết quả AI trả sai định dạng.` : ''),
      )
      await loadQuestions()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setFilling(false)
    }
  }

  async function resolveSuggestion(question: Question, use: boolean) {
    try {
      await api(`/manage/questions/${question.id}`, {
        method: 'PATCH',
        body: JSON.stringify(use ? { explanation: question.suggestedExplanation } : { dismissSuggestion: true }),
      })
      await loadQuestions()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  async function setStatus(question: Question, status: QuestionStatus) {
    try {
      await api(`/manage/questions/${question.id}`, { method: 'PATCH', body: JSON.stringify({ status }) })
      await reloadAll()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  async function deleteQuestion(question: Question) {
    if (!await askConfirm('Xóa câu hỏi này?')) return
    try {
      await api(`/manage/questions/${question.id}`, { method: 'DELETE' })
      await reloadAll()
    } catch (err) {
      if (err instanceof ApiError && err.code === 'QUESTION_IN_USE') {
        if (await askConfirm('Câu này đã có lượt làm bài nên không xóa được. Chuyển sang lưu trữ để không dùng nữa?'))
          await setStatus(question, 'ARCHIVED')
        return
      }
      setError((err as Error).message)
    }
  }

  const lessons = course?.chapters.flatMap((c) => c.lessons.map((l) => ({ id: l.id, title: l.title }))) ?? []
  const totalPages = list ? Math.ceil(list.total / list.pageSize) : 0
  const allCount = topics.reduce((s, t) => s + t.questionCount, 0)

  return (
    <section className="stack">
      <div className="page-head">
        <div>
          <p className="muted small">
            <Link to={`/manage/courses/${courseId}`}><ArrowLeft size={16} /> {course?.title ?? 'Khóa học'}</Link>
          </p>
          <h1>
          <TitleIcon icon={ListChecks} color="#0ea5e9" />
          Ngân hàng câu hỏi
        </h1>
        </div>
        <div className="row">
          <Link className="button secondary" to={`/manage/courses/${courseId}/blueprints`}><ClipboardList size={18} aria-hidden="true" /> Đề thi thử</Link>
          <button className="ai" onClick={() => setShowAi((v) => !v)} disabled={topics.length === 0}>
            {showAi ? 'Đóng AI' : <><Sparkles size={18} aria-hidden="true" /> Tạo bằng AI</>}
          </button>
          <button className="ai" onClick={() => void aiReview()} disabled={reviewing}>
            {reviewing ? 'AI đang rà soát...' : <><Sparkles size={18} aria-hidden="true" /> AI rà soát</>}
          </button>
          <button className="ai" onClick={() => void aiFill()} disabled={filling}>
            {filling ? 'AI đang viết...' : <><Sparkles size={18} aria-hidden="true" /> AI viết giải thích</>}
          </button>
          <button className="secondary" onClick={() => setShowImport((v) => !v)}><FileSpreadsheet size={18} aria-hidden="true" />
            {showImport ? 'Đóng nhập Excel' : 'Nhập từ Excel'}
          </button>
          <button className="ok" onClick={() => setEditing('new')} disabled={topics.length === 0}><Plus size={18} aria-hidden="true" /> Thêm câu hỏi
          </button>
        </div>
      </div>

      {error && <p className="error">{error}</p>}
      {notice && <p className="notice">{notice}</p>}
      {showImport && <ImportPanel courseId={courseId} onImported={() => void reloadAll()} />}
      {showAi && (
        <AiGeneratePanel
          courseId={courseId}
          topics={topics}
          lessons={lessons}
          onCreated={(n) => {
            // Chuyển sang danh sách câu chờ duyệt để giảng viên xem ngay
            if (n > 0) setFilter('status', 'DRAFT')
            void reloadAll()
          }}
        />
      )}

      <div className="bank">
        <aside className="card bank-topics">
          <h2>Chủ đề</h2>
          <ul>
            <li>
              <button className={topicId ? 'topic-item' : 'topic-item active'} onClick={() => setFilter('topic', '')}>
                <span>Tất cả</span>
                <span className="muted small">{allCount}</span>
              </button>
            </li>
            {topics.map((t) => (
              <li key={t.id} className="topic-li">
                <button
                  className={t.id === topicId ? 'topic-item active' : 'topic-item'}
                  onClick={() => setFilter('topic', t.id)}
                >
                  <span>{t.name}</span>
                  <span className="muted small">{t.questionCount}</span>
                </button>
                <span className="topic-actions">
                  <button className="link small" aria-label={`Sửa chủ đề ${t.name}`} onClick={() => void renameTopic(t)}><Pencil size={16} aria-hidden="true" /> Sửa</button>
                  <button className="link danger small" aria-label={`Xóa chủ đề ${t.name}`} onClick={() => void deleteTopic(t)}><Trash size={16} aria-hidden="true" /> Xóa</button>
                </span>
              </li>
            ))}
          </ul>
          <form className="inline-form" onSubmit={addTopic}>
            <input name="name" placeholder="Chủ đề mới" maxLength={100} required />
            <button type="submit" className="ok"><Plus size={18} aria-hidden="true" /> Thêm</button>
          </form>
          {topics.length === 0 && (
            <p className="muted small">Tạo chủ đề trước khi thêm câu hỏi, hoặc nhập từ Excel.</p>
          )}
        </aside>

        <div className="stack bank-main">
          <div className="card filters">
            <select value={type} onChange={(e) => setFilter('type', e.target.value)}>
              <option value="">Mọi loại</option>
              {Object.entries(TYPE_LABEL).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
            <select value={status} onChange={(e) => setFilter('status', e.target.value)} aria-label="Trạng thái">
              <option value="">Đang dùng và chờ duyệt</option>
              <option value="DRAFT">Chờ duyệt (AI)</option>
              <option value="ACTIVE">Đang dùng</option>
              <option value="ARCHIVED">Lưu trữ</option>
            </select>
            <select value={flag} onChange={(e) => setFilter('flag', e.target.value)} aria-label="Cảnh báo AI">
              <option value="">Mọi cảnh báo AI</option>
              <option value="ANY">Có cảnh báo</option>
              {Object.entries(REVIEW_FLAG_LABEL).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
            <select value={difficulty} onChange={(e) => setFilter('difficulty', e.target.value)}>
              <option value="">Mọi độ khó</option>
              {Object.entries(DIFFICULTY_LABEL).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
            <form
              className="search"
              onSubmit={(e) => {
                e.preventDefault()
                setFilter('q', String(new FormData(e.currentTarget).get('q') ?? '').trim())
              }}
            >
              <input name="q" type="search" placeholder="Tìm trong nội dung..." defaultValue={q} key={q} />
              <button type="submit" className="info"><Search size={18} aria-hidden="true" /> Tìm</button>
            </form>
          </div>

          {editing === 'new' && (
            <div className="card">
              <h2>Câu hỏi mới</h2>
              <QuestionForm
                topics={topics}
                lessons={lessons}
                defaultTopicId={topicId || undefined}
                onSave={(input) => saveQuestion(input)}
                onCancel={() => setEditing(null)}
              />
            </div>
          )}

          {(list?.items.some((x) => x.status === 'DRAFT') || selected.size > 0) && (
            <div className="card bulk-bar" role="toolbar" aria-label="Duyệt hàng loạt">
              <span className="small">
                {selected.size ? `Đã chọn ${selected.size} câu chờ duyệt` : 'Chọn câu chờ duyệt để duyệt hoặc loại nhiều câu'}
              </span>
              <button
                className="link small"
                onClick={() => setSelected(new Set(list?.items.filter((x) => x.status === 'DRAFT').map((x) => x.id)))}
              >
                Chọn tất cả trên trang
              </button>
              {selected.size > 0 && (
                <>
                  <button className="ok" onClick={() => void bulk('APPROVE')} disabled={bulkBusy}><CheckCheck size={18} aria-hidden="true" />
                    Duyệt {selected.size} câu
                  </button>
                  <button className="secondary" onClick={() => void bulk('REJECT')} disabled={bulkBusy}><Ban size={18} aria-hidden="true" /> Loại</button>
                  <button className="link small" onClick={() => setSelected(new Set())}>
                    Bỏ chọn
                  </button>
                </>
              )}
            </div>
          )}

          {!list && <p className="muted">Đang tải...</p>}
          {list && (
            <p className="muted small">
              {list.total} câu hỏi{list.total > 0 && totalPages > 1 && ` · trang ${page}/${totalPages}`}
            </p>
          )}
          {list?.items.length === 0 && <p className="muted">Không có câu hỏi nào khớp bộ lọc.</p>}

          {list?.items.map((question) =>
            editing === question.id ? (
              <div key={question.id} className="card">
                <h2>Sửa câu hỏi</h2>
                <QuestionForm
                  question={question}
                  topics={topics}
                  lessons={lessons}
                  onSave={(input) => saveQuestion(input, question.id)}
                  onCancel={() => setEditing(null)}
                />
              </div>
            ) : (
              <article key={question.id} className="card question-card">
                <div className="question-meta">
                  {question.status === 'DRAFT' && (
                    <input
                      type="checkbox"
                      checked={selected.has(question.id)}
                      onChange={() => toggle(question.id)}
                      aria-label={`Chọn câu: ${question.content.slice(0, 60)}`}
                    />
                  )}
                  <span className="badge">{question.topic.name}</span>
                  <span className="badge">{TYPE_LABEL[question.type]}</span>
                  <span className={`badge diff-${question.difficulty.toLowerCase()}`}>
                    {DIFFICULTY_LABEL[question.difficulty]}
                  </span>
                  {question.status === 'DRAFT' && <span className="badge wrong">Chờ duyệt</span>}
                  {question.proposedBy && <span className="badge">Học viên đề xuất: {question.proposedBy.fullName}</span>}
                  {question.source !== 'MANUAL' && (
                    <span className="badge">{SOURCE_LABEL[question.source]}</span>
                  )}
                </div>
                {question.aiReview && question.aiReview.flags.length > 0 && (
                  <div className="review-flags" role="note">
                    {question.aiReview.flags.map((f) => (
                      <span key={f} className="badge warn">
                        <TriangleAlert size={14} /> {REVIEW_FLAG_LABEL[f]}
                      </span>
                    ))}
                    {question.aiReview.note && <span className="small">{question.aiReview.note}</span>}
                  </div>
                )}
                <MarkdownContent className="question-content pre-line">{question.content}</MarkdownContent>
                <ul className="answer-list">
                  {question.options.map((o, i) => (
                    <li key={o.id} className={o.isCorrect ? 'correct' : undefined}>
                      <span className="option-letter">{LETTERS[i]}</span> <MarkdownContent>{o.content}</MarkdownContent>
                      {o.isCorrect && <span className="sr-only"> (đúng)</span>}
                    </li>
                  ))}
                </ul>
                {question.explanation && (
                  <div className="muted small pre-line">Giải thích: <MarkdownContent>{question.explanation}</MarkdownContent></div>
                )}
                {question.suggestedExplanation && (
                  <div className="source-excerpt small">
                    <p>
                      <strong>Giải thích AI đề xuất (chưa dùng):</strong> {question.suggestedExplanation}
                    </p>
                    <div className="row tight">
                      <button className="ok small" onClick={() => void resolveSuggestion(question, true)}><Check size={16} aria-hidden="true" /> Dùng</button>
                      <button className="link small" onClick={() => void resolveSuggestion(question, false)}>
                        Bỏ
                      </button>
                    </div>
                  </div>
                )}
                {question.lesson && <p className="muted small">Bài học: {question.lesson.title}</p>}
                {question.status === 'DRAFT' && question.sourceExcerpt && (
                  <blockquote className="source-excerpt small">
                    <strong>Căn cứ trong tài liệu:</strong> {question.sourceExcerpt}
                  </blockquote>
                )}
                <div className="row tight">
                  {question.status === 'DRAFT' && (
                    <button className="ok" onClick={() => void setStatus(question, 'ACTIVE')}><Check size={18} aria-hidden="true" /> Duyệt</button>
                  )}
                  {question.status === 'ARCHIVED' && (
                    <button className="secondary" onClick={() => void setStatus(question, 'ACTIVE')}>Dùng lại</button>
                  )}
                  <button className="secondary" onClick={() => setEditing(question.id)}><Pencil size={16} aria-hidden="true" /> Sửa</button>
                  {/* Tách xa nút Sửa để khó bấm nhầm */}
                  <button className="secondary delete-action" onClick={() => void deleteQuestion(question)}><Trash size={16} aria-hidden="true" /> Xóa</button>
                </div>
              </article>
            ),
          )}

          {totalPages > 1 && (
            <nav className="pager">
              <button className="secondary" disabled={page <= 1} onClick={() => setFilter('page', String(page - 1))}><ChevronLeft size={18} aria-hidden="true" /> Trước</button>
              <span>
                Trang {page}/{totalPages}
              </span>
              <button className="secondary" disabled={page >= totalPages} onClick={() => setFilter('page', String(page + 1))}>Sau <ChevronRight size={18} aria-hidden="true" /></button>
            </nav>
          )}
        </div>
      </div>
    </section>
  )
}
