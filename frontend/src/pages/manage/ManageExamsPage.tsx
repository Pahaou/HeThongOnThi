import { SeaState } from '../../components/SeaState'
import { Eyebrow } from '../../components/Eyebrow'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api } from '../../lib/api'
import { toLocalInput, type ManageExamRow } from '../../lib/exams'
import { formatDateTime, type ManageBlueprint } from '../../lib/practice'
import type { Topic } from '../../lib/questions'
import { BlueprintForm } from './BlueprintsPage'
import { ArrowLeft, Plus, RotateCcw, X } from 'lucide-react'

export function ManageExamsPage() {
  const { id: courseId = '' } = useParams()
  const navigate = useNavigate()
  const [exams, setExams] = useState<ManageExamRow[] | null>(null)
  const [examsError, setExamsError] = useState<string | null>(null)
  // null = chưa tải được, khác với [] = khóa chưa có ma trận
  const [blueprints, setBlueprints] = useState<ManageBlueprint[] | null>(null)
  const [blueprintsError, setBlueprintsError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [blueprintId, setBlueprintId] = useState('')
  // Có giá trị = đang mở form tạo ma trận
  const [topics, setTopics] = useState<Topic[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Tải độc lập: một danh sách lỗi thì danh sách kia vẫn dùng được
  const loadExams = useCallback(() => {
    setExamsError(null)
    return api<ManageExamRow[]>(`/manage/courses/${courseId}/exams`)
      .then(setExams)
      .catch((err: Error) => setExamsError(err.message))
  }, [courseId])
  const loadBlueprints = useCallback(() => {
    setBlueprintsError(null)
    return api<ManageBlueprint[]>(`/manage/courses/${courseId}/blueprints`)
      .then(setBlueprints)
      .catch((err: Error) => setBlueprintsError(err.message))
  }, [courseId])

  useEffect(() => {
    void loadExams()
    void loadBlueprints()
  }, [loadExams, loadBlueprints])

  async function openBlueprintForm() {
    setError(null)
    try {
      setTopics(await api<Topic[]>(`/manage/courses/${courseId}/topics`))
    } catch (err) {
      setError((err as Error).message)
    }
  }

  /** Lưu ma trận xong thì chọn sẵn ma trận đó và mở form kỳ thi. */
  async function saveBlueprint(body: object) {
    const created = await api<{ id: string }>(`/manage/courses/${courseId}/blueprints`, {
      method: 'POST',
      body: JSON.stringify(body),
    })
    await loadBlueprints()
    setBlueprintId(created.id)
    setTopics(null)
    setCreating(true)
  }

  async function onCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    setError(null)
    try {
      const exam = await api<{ id: string }>(`/manage/courses/${courseId}/exams`, {
        method: 'POST',
        body: JSON.stringify({
          title: String(form.get('title')).trim(),
          blueprintId: String(form.get('blueprintId')),
          opensAt: new Date(String(form.get('opensAt'))).toISOString(),
          closesAt: new Date(String(form.get('closesAt'))).toISOString(),
          durationSec: Math.round(Number(form.get('minutes')) * 60),
          shuffleOptions: form.get('shuffleOptions') === 'on',
        }),
      })
      navigate(`/manage/exams/${exam.id}`)
    } catch (err) {
      setError((err as Error).message)
    }
  }

  // Gợi ý mặc định: mở sau 1 giờ, đóng sau 3 giờ
  const defaultOpen = toLocalInput(new Date(Date.now() + 3600_000).toISOString())
  const defaultClose = toLocalInput(new Date(Date.now() + 3 * 3600_000).toISOString())

  return (
    <section className="stack">
      <div className="page-head">
        <div>
          <p className="muted small">
            <Link to={`/manage/courses/${courseId}`}><ArrowLeft size={16} /> Khóa học</Link>
          </p>
          <h1>
          <Eyebrow>Đấu trường thủy cung</Eyebrow>
          Kỳ thi chính thức
        </h1>
        </div>
        {blueprints?.length === 0 ? (
          <button className="ok" onClick={() => void openBlueprintForm()} disabled={!!topics}>
            <Plus size={18} aria-hidden="true" /> Tạo ma trận đề trước
          </button>
        ) : (
          <button className={creating ? 'secondary' : 'ok'} onClick={() => setCreating((v) => !v)} disabled={!blueprints}>
            {creating ? <><X size={18} aria-hidden="true" /> Đóng</> : <><Plus size={18} aria-hidden="true" /> Tạo kỳ thi</>}
          </button>
        )}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {blueprintsError && (
        <div className="row" role="alert">
          <p className="error">Không tải được ma trận đề: {blueprintsError}</p>
          <button className="secondary" onClick={() => void loadBlueprints()}>
            <RotateCcw size={18} aria-hidden="true" /> Thử lại
          </button>
        </div>
      )}
      {blueprints?.length === 0 && !topics && (
        <SeaState kind="empty">
          Khóa này chưa có ma trận đề để làm khung cho kỳ thi. Bấm “Tạo ma trận đề trước” để tạo ngay tại đây.
        </SeaState>
      )}

      {topics?.length === 0 && (
        <p className="notice">
          Khóa học chưa có chủ đề nào.{' '}
          <Link to={`/manage/courses/${courseId}/questions`}>Thêm câu hỏi vào ngân hàng</Link> trước.
        </p>
      )}
      {topics && topics.length > 0 && (
        <div className="card">
          <h2>Ma trận đề mới</h2>
          <BlueprintForm
            topics={topics}
            hint="Ma trận lưu ở dạng bản nháp trong mục Đề thi thử, học viên chưa thấy. Kỳ thi dùng được ngay."
            onSave={saveBlueprint}
            onCancel={() => setTopics(null)}
          />
        </div>
      )}

      {creating && blueprints && blueprints.length > 0 && (
        <form className="card question-form" onSubmit={onCreate}>
          <h2>Kỳ thi mới</h2>
          <div className="row">
            <label className="grow">
              Tên kỳ thi
              <input name="title" required maxLength={200} placeholder="vd. Thi giữa kỳ" />
            </label>
            <label className="grow">
              Ma trận đề (chép từ đề thi thử)
              <select
                name="blueprintId"
                required
                value={blueprintId || blueprints[0].id}
                onChange={(e) => setBlueprintId(e.target.value)}
              >
                {blueprints.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title} ({b.totalQuestions} câu){b.ready ? '' : ' - kho thiếu câu'}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="row">
            <label>
              Mở đề
              <input name="opensAt" type="datetime-local" defaultValue={defaultOpen} required />
            </label>
            <label>
              Đóng đề
              <input name="closesAt" type="datetime-local" defaultValue={defaultClose} required />
            </label>
            <label>
              Thời gian làm (phút)
              <input name="minutes" type="number" min={1} max={300} defaultValue={45} required />
            </label>
          </div>
          <label className="choice">
            <input name="shuffleOptions" type="checkbox" defaultChecked /> Xáo trộn thứ tự phương án
          </label>
          <p className="muted small">
            Mỗi thí sinh nhận một đề ngẫu nhiên theo ma trận, thứ tự câu khác nhau. Thí sinh vào muộn thì hạn nộp bị cắt ở giờ
            đóng đề.
          </p>
          <div className="row">
            <button type="submit" className="ok"><Plus size={18} aria-hidden="true" /> Tạo kỳ thi</button>
            <button type="button" className="secondary" onClick={() => void openBlueprintForm()} disabled={!!topics}>
              <Plus size={18} aria-hidden="true" /> Tạo ma trận mới
            </button>
          </div>
        </form>
      )}

      {!exams && !examsError && <SeaState />}
      {examsError && (
        <SeaState kind="error">
          Không tải được danh sách kỳ thi: {examsError}{' '}
          <button className="secondary" onClick={() => void loadExams()}>
            <RotateCcw size={18} aria-hidden="true" /> Thử lại
          </button>
        </SeaState>
      )}
      {exams?.length === 0 && !creating && <p className="muted">Chưa có kỳ thi nào.</p>}
      {exams && exams.length > 0 && (
        <div className="card table-wrap">
          <table>
            <thead>
              <tr>
                <th>Kỳ thi</th>
                <th>Mở → đóng</th>
                <th>Đề</th>
                <th>Thí sinh</th>
                <th>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {exams.map((e) => (
                <tr key={e.id}>
                  <td>
                    <Link to={`/manage/exams/${e.id}`}>{e.title}</Link>
                  </td>
                  <td className="small">
                    {formatDateTime(e.opensAt)} → {formatDateTime(e.closesAt)}
                  </td>
                  <td className="small">
                    {e.totalQuestions} câu · {Math.round(e.durationSec / 60)} phút
                  </td>
                  <td>{e.candidateCount}</td>
                  <td>
                    <span className={e.status === 'PUBLISHED' ? 'badge ok' : 'badge'}>
                      {e.status === 'PUBLISHED' ? 'Đã công bố' : 'Bản nháp'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
