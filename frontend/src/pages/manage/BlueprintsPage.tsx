import { SeaState } from '../../components/SeaState'
import { Eyebrow } from '../../components/Eyebrow'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { api } from '../../lib/api'
import type { BlueprintRule, ManageBlueprint } from '../../lib/practice'
import { DIFFICULTY_LABEL, type Difficulty, type Topic } from '../../lib/questions'
import { ArrowLeft, Check, EyeOff, Pencil, Plus, Rocket, Save, Sparkles, Trash, X } from 'lucide-react'
import { askConfirm } from '../../lib/dialog'

/** Ma trận AI đề xuất, đã được server kiểm tra; giảng viên sửa rồi tự lưu */
interface Suggestion {
  title: string
  durationSec: number
  rationale: string
  rules: { topicId: string; topicName: string; difficulty: Difficulty; count: number; available: number }[]
}

function AiBlueprintPanel({ courseId, onUse }: { courseId: string; onUse: (s: Suggestion) => void }) {
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      setSuggestion(
        await api<Suggestion>(`/manage/courses/${courseId}/ai/suggest-blueprint`, {
          method: 'POST',
          body: JSON.stringify({
            goal: String(form.get('goal')).trim() || undefined,
            totalQuestions: Number(form.get('total')),
            durationMin: Number(form.get('minutes')),
          }),
        }),
      )
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function fillGap(r: Suggestion['rules'][number]) {
    setBusy(true)
    setError(null)
    try {
      const res = await api<{ created: number }>(`/manage/courses/${courseId}/ai/fill-gap`, {
        method: 'POST',
        body: JSON.stringify({
          topicId: r.topicId,
          difficulty: r.difficulty,
          count: Math.min(20, r.count - r.available),
        }),
      })
      setNotice(
        `AI đã sinh ${res.created} câu "${r.topicName}" (${DIFFICULTY_LABEL[r.difficulty]}) ở trạng thái chờ duyệt. ` +
          'Câu chỉ được tính vào kho sau khi bạn duyệt trong Ngân hàng câu hỏi.',
      )
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card stack">
      <div>
        <h2>✦ AI đề xuất ma trận đề</h2>
        <p className="muted small">
          AI đọc dàn bài và số câu đang có trong ngân hàng để đề xuất. Hệ thống kiểm tra đề xuất và báo chỗ kho còn thiếu;
          bạn sửa rồi tự lưu.
        </p>
      </div>
      <form className="row" onSubmit={onSubmit}>
        <label className="grow">
          Mục tiêu đề (không bắt buộc)
          <input name="goal" maxLength={500} placeholder="vd. Ôn cuối kỳ, tập trung HTTP và CSS" />
        </label>
        <label>
          Số câu
          <input name="total" type="number" min={5} max={100} defaultValue={30} required />
        </label>
        <label>
          Phút
          <input name="minutes" type="number" min={5} max={180} defaultValue={45} required />
        </label>
        <button type="submit" className="ai" disabled={busy}><Sparkles size={18} aria-hidden="true" />
          {busy ? 'Đang xử lý...' : 'Đề xuất'}
        </button>
      </form>
      {error && <p className="error">{error}</p>}
      {notice && <p className="notice">{notice}</p>}
      {suggestion && (
        <>
          <p className="small">
            <strong>{suggestion.title}</strong> · {Math.round(suggestion.durationSec / 60)} phút · {suggestion.rationale}
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Chủ đề</th>
                  <th>Độ khó</th>
                  <th>Số câu</th>
                  <th>Kho có</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {suggestion.rules.map((r) => (
                  <tr key={r.topicId + r.difficulty}>
                    <td>{r.topicName}</td>
                    <td>{DIFFICULTY_LABEL[r.difficulty]}</td>
                    <td>{r.count}</td>
                    <td>{r.available}</td>
                    <td>
                      {r.available >= r.count ? (
                        <span className="badge ok">Đủ</span>
                      ) : (
                        <button className="secondary small" disabled={busy} onClick={() => void fillGap(r)}><Sparkles size={16} aria-hidden="true" />
                          Thiếu {r.count - r.available} · Sinh bù bằng AI
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div>
            <button className="ok" onClick={() => onUse(suggestion)}><Check size={18} aria-hidden="true" /> Dùng ma trận này</button>
          </div>
        </>
      )}
    </div>
  )
}

export function BlueprintForm({
  blueprint,
  initial,
  topics,
  hint = 'Sau khi lưu, đề chuyển về bản nháp. Kiểm tra số câu trong kho rồi bấm Công bố.',
  onSave,
  onCancel,
}: {
  blueprint?: ManageBlueprint
  /** Ma trận AI đề xuất, điền sẵn vào form đề mới */
  initial?: Suggestion
  topics: Topic[]
  hint?: string
  onSave: (body: { title: string; durationSec: number; rules: BlueprintRule[] }) => Promise<void>
  onCancel: () => void
}) {
  const [rules, setRules] = useState<BlueprintRule[]>(
    blueprint?.rules.map((r) => ({ topicId: r.topic.id, difficulty: r.difficulty, count: r.count })) ??
      initial?.rules.map((r) => ({ topicId: r.topicId, difficulty: r.difficulty, count: r.count })) ?? [
      { topicId: topics[0]?.id ?? '', difficulty: 'EASY', count: 5 },
    ],
  )
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const total = rules.reduce((s, r) => s + (r.count || 0), 0)

  function setRule(i: number, patch: Partial<BlueprintRule>) {
    setRules((list) => list.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    setSaving(true)
    setError(null)
    try {
      await onSave({
        title: String(form.get('title')).trim(),
        durationSec: Math.round(Number(form.get('minutes')) * 60),
        rules,
      })
    } catch (err) {
      setError((err as Error).message)
      setSaving(false)
    }
  }

  return (
    <form className="question-form" onSubmit={onSubmit}>
      <div className="row">
        <label className="grow">
          Tên đề
          <input name="title" defaultValue={blueprint?.title ?? initial?.title} required maxLength={200} placeholder="vd. Thi thử giữa kỳ" />
        </label>
        <label>
          Thời gian (phút)
          <input
            name="minutes"
            type="number"
            min={1}
            max={180}
            defaultValue={Math.round((blueprint?.durationSec ?? initial?.durationSec ?? 900) / 60)}
            required
          />
        </label>
      </div>

      <fieldset className="options-editor">
        <legend>
          Ma trận đề <span className="muted small">(tổng {total} câu)</span>
        </legend>
        {rules.map((r, i) => (
          <div key={i} className="option-row">
            <select className="grow" value={r.topicId} onChange={(e) => setRule(i, { topicId: e.target.value })}>
              {topics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <select value={r.difficulty} onChange={(e) => setRule(i, { difficulty: e.target.value as Difficulty })}>
              {Object.entries(DIFFICULTY_LABEL).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              max={100}
              value={r.count}
              onChange={(e) => setRule(i, { count: Number(e.target.value) })}
              aria-label="Số câu"
              className="count-input"
            />
            <span className="muted small">câu</span>
            <button
              type="button"
              className="icon"
              title="Xóa dòng"
              disabled={rules.length <= 1}
              onClick={() => setRules((list) => list.filter((_, j) => j !== i))}
            >
              <X size={16} />
            </button>
          </div>
        ))}
        <div>
          <button
            type="button"
            className="secondary"
            onClick={() => setRules((list) => [...list, { topicId: topics[0]?.id ?? '', difficulty: 'MEDIUM', count: 5 }])}
          ><Plus size={18} aria-hidden="true" /> Thêm dòng
          </button>
        </div>
      </fieldset>
      <p className="muted small">{hint}</p>

      {error && <p className="error">{error}</p>}
      <div className="row">
        <button type="submit" className="ok" disabled={saving}><Save size={18} aria-hidden="true" />
          {saving ? 'Đang lưu...' : 'Lưu đề'}
        </button>
        <button type="button" className="secondary" onClick={onCancel}><X size={18} aria-hidden="true" /> Hủy</button>
      </div>
    </form>
  )
}

export function BlueprintsPage() {
  const { id: courseId = '' } = useParams()
  const [blueprints, setBlueprints] = useState<ManageBlueprint[] | null>(null)
  const [topics, setTopics] = useState<Topic[]>([])
  const [editing, setEditing] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showAi, setShowAi] = useState(false)
  const [initial, setInitial] = useState<Suggestion | undefined>()

  const load = useCallback(
    () =>
      Promise.all([
        api<ManageBlueprint[]>(`/manage/courses/${courseId}/blueprints`),
        api<Topic[]>(`/manage/courses/${courseId}/topics`),
      ])
        .then(([b, t]) => {
          setBlueprints(b)
          setTopics(t)
        })
        .catch((e: Error) => setError(e.message)),
    [courseId],
  )

  useEffect(() => {
    void load()
  }, [load])

  async function save(body: object, blueprintId?: string) {
    await api(blueprintId ? `/manage/blueprints/${blueprintId}` : `/manage/courses/${courseId}/blueprints`, {
      method: blueprintId ? 'PUT' : 'POST',
      body: JSON.stringify(body),
    })
    setEditing(null)
    await load()
  }

  async function run(action: () => Promise<unknown>) {
    setError(null)
    try {
      await action()
      await load()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <section className="stack">
      <div className="page-head">
        <div>
          <p className="muted small">
            <Link to={`/manage/courses/${courseId}`}><ArrowLeft size={16} /> Khóa học</Link> ·{' '}
            <Link to={`/manage/courses/${courseId}/questions`}>Ngân hàng câu hỏi</Link>
          </p>
          <h1>
          <Eyebrow>Bản đồ đề thi</Eyebrow>
          Đề thi thử
        </h1>
        </div>
        <div className="row">
          <button className="ai" onClick={() => setShowAi((v) => !v)} disabled={topics.length === 0}>
            {showAi ? 'Đóng AI' : <><Sparkles size={18} aria-hidden="true" /> AI đề xuất ma trận</>}
          </button>
          <button
            className="ok"
            onClick={() => {
              setInitial(undefined)
              setEditing('new')
            }}
            disabled={topics.length === 0}
          ><Plus size={18} aria-hidden="true" /> Tạo đề</button>
        </div>
      </div>
      {showAi && (
        <AiBlueprintPanel
          courseId={courseId}
          onUse={(s) => {
            setInitial(s)
            // key đổi theo đề xuất để form nhận giá trị mới
            setEditing('new')
          }}
        />
      )}

      {error && <p className="error">{error}</p>}
      {topics.length === 0 && blueprints && (
        <p className="muted">Khóa học chưa có chủ đề nào. Thêm câu hỏi vào ngân hàng trước.</p>
      )}

      {editing === 'new' && (
        <div className="card">
          <h2>Đề mới</h2>
          <BlueprintForm
            key={initial ? initial.title + initial.rules.length : 'blank'}
            initial={initial}
            topics={topics}
            onSave={(b) => save(b)}
            onCancel={() => setEditing(null)}
          />
        </div>
      )}

      {!blueprints && <SeaState />}
      {blueprints?.length === 0 && editing !== 'new' && <p className="muted">Chưa có đề thi thử nào.</p>}

      {blueprints?.map((b) =>
        editing === b.id ? (
          <div key={b.id} className="card">
            <h2>Sửa đề</h2>
            <BlueprintForm blueprint={b} topics={topics} onSave={(body) => save(body, b.id)} onCancel={() => setEditing(null)} />
          </div>
        ) : (
          <article key={b.id} className="card stack">
            <div className="chapter-head">
              <div>
                <h2>{b.title}</h2>
                <p className="muted small">
                  {b.totalQuestions} câu · {Math.round(b.durationSec / 60)} phút
                </p>
              </div>
              <div className="row tight">
                <span className={b.published ? 'badge ok' : 'badge'}>{b.published ? 'Đã công bố' : 'Bản nháp'}</span>
                {!b.ready && <span className="badge wrong">Kho thiếu câu</span>}
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Chủ đề</th>
                    <th>Độ khó</th>
                    <th>Số câu</th>
                    <th>Kho hiện có</th>
                  </tr>
                </thead>
                <tbody>
                  {b.rules.map((r) => (
                    <tr key={`${r.topic.id}-${r.difficulty}`}>
                      <td>{r.topic.name}</td>
                      <td>{DIFFICULTY_LABEL[r.difficulty]}</td>
                      <td>{r.count}</td>
                      <td className={r.available < r.count ? 'error' : undefined}>
                        {r.available}
                        {r.available < r.count && ` (thiếu ${r.count - r.available})`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="row tight">
              <button
                className={b.published ? 'secondary' : 'ok'}
                onClick={() =>
                  void run(() =>
                    api(`/manage/blueprints/${b.id}/publish`, {
                      method: 'PATCH',
                      body: JSON.stringify({ published: !b.published }),
                    }),
                  )
                }
              >
                {b.published ? <><EyeOff size={18} aria-hidden="true" /> Chuyển về nháp</> : <><Rocket size={18} aria-hidden="true" /> Công bố</>}
              </button>
              <button className="link" onClick={() => setEditing(b.id)}><Pencil size={16} aria-hidden="true" /> Sửa</button>
              <button
                className="link danger"
                onClick={async () => {
                  if (await askConfirm(`Xóa đề "${b.title}"? Lịch sử làm bài của học viên vẫn giữ lại.`)) {
                    void run(() => api(`/manage/blueprints/${b.id}`, { method: 'DELETE' }))
                  }
                }}
              ><Trash size={16} aria-hidden="true" /> Xóa</button>
            </div>
          </article>
        ),
      )}
    </section>
  )
}
