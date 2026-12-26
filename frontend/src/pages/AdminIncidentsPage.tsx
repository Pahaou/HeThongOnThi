import { Check, Image, Play, Wrench } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Eyebrow } from '../components/Eyebrow'
import { SeaState } from '../components/SeaState'
import { api, downloadFile } from '../lib/api'
import { askConfirm } from '../lib/dialog'
import {
  FEATURE_LABEL,
  formatDateTime,
  useMaintenance,
  usePolled,
  type Incident,
  type IncidentStatus,
  type Maintenance,
} from '../lib/incidents'

const STATUS: Record<IncidentStatus, { label: string; cls: string }> = {
  NEW: { label: 'Mới', cls: 'badge wrong' },
  IN_PROGRESS: { label: 'Đang xử lý', cls: 'badge warn' },
  RESOLVED: { label: 'Đã khắc phục', cls: 'badge ok' },
}

/** Ô datetime-local cần giờ địa phương, không kèm múi giờ */
function toLocalInput(d: Date) {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}
const inTwoHours = () => toLocalInput(new Date(Date.now() + 2 * 3600_000))

export function AdminIncidentsPage() {
  const { data: incidents, refresh } = usePolled<Incident[]>('/incidents')
  const { maintenance, refresh: refreshMaintenance } = useMaintenance()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await action()
      setNotice(done)
      await Promise.all([refresh(), refreshMaintenance()])
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function stop() {
    if (!(await askConfirm('Đã sửa xong và kiểm tra lại? Tắt bảo trì thì giảng viên tạo được khóa học ngay.'))) return
    await run(() => api('/maintenance/course-create', { method: 'DELETE' }), 'Đã tắt bảo trì, chức năng tạo khóa học đã mở lại.')
  }

  async function advance(i: Incident) {
    const status = i.status === 'NEW' ? 'IN_PROGRESS' : 'RESOLVED'
    if (
      status === 'RESOLVED' &&
      !(await askConfirm(`Chuyển sang Đã khắc phục và gửi thông báo cho ${i.affected} giảng viên bị ảnh hưởng?`))
    )
      return
    await run(
      () => api(`/incidents/${i.id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
      status === 'RESOLVED' ? `Đã khắc phục. ${i.affected} giảng viên nhận được thông báo.` : 'Đã chuyển sang Đang xử lý.',
    )
  }

  const blocked = (i: Incident) => i.status === 'IN_PROGRESS' && i.feature === 'COURSE_CREATE' && !!maintenance

  return (
    <section className="stack">
      <h1>
        <Eyebrow>Trạm cứu hộ</Eyebrow>
        Sự cố và bảo trì
      </h1>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}

      <MaintenanceForm
        // Bật, gia hạn hay tắt xong thì nạp lại giá trị đang áp dụng
        key={maintenance?.expectedEndAt ?? 'off'}
        maintenance={maintenance}
        busy={busy}
        onSave={(body) =>
          run(
            () => api('/maintenance/course-create', { method: 'PUT', body: JSON.stringify(body) }),
            maintenance ? 'Đã cập nhật bảo trì.' : 'Đã bật bảo trì. Giảng viên chưa tạo được khóa mới, vẫn lưu nháp được.',
          )
        }
        onStop={() => void stop()}
      />

      <h2>Danh sách sự cố</h2>
      {!incidents && <SeaState />}
      {incidents?.length === 0 && <p className="muted">Chưa có sự cố nào được báo.</p>}
      {incidents?.map((i) => (
        <article key={i.id} className="card stack incident">
          <div className="incident-head">
            <h3>
              {FEATURE_LABEL[i.feature]} <span className="muted small">Mã lỗi {i.errorCode}</span>
            </h3>
            <span className={STATUS[i.status].cls}>{STATUS[i.status].label}</span>
          </div>
          <p>
            <strong>{i.affected} giảng viên bị ảnh hưởng</strong>, báo lần đầu {formatDateTime(i.createdAt)}
            {i.resolvedAt && `, khắc phục ${formatDateTime(i.resolvedAt)}`}
          </p>
          <details>
            <summary>Chi tiết người báo</summary>
            <ul>
              {i.reports.map((r) => (
                <li key={r.id}>
                  <strong>{r.user.fullName}</strong> ({r.user.email}), {formatDateTime(r.updatedAt)}
                  {r.reportCount > 1 && `, báo ${r.reportCount} lần`}
                  {r.message && <p>{r.message}</p>}
                  {r.hasImage && (
                    <button
                      type="button"
                      className="link"
                      onClick={() =>
                        void downloadFile(`/incidents/reports/${r.id}/image`, `bao-loi-${r.id}`).catch((e: Error) =>
                          setError(e.message),
                        )
                      }
                    >
                      <Image size={16} aria-hidden="true" /> Tải ảnh chụp màn hình
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </details>
          {i.status !== 'RESOLVED' && (
            <div className="row">
              <button type="button" className="ok" disabled={busy || blocked(i)} onClick={() => void advance(i)}>
                {i.status === 'NEW' ? (
                  <>
                    <Play size={16} aria-hidden="true" /> Bắt đầu xử lý
                  </>
                ) : (
                  <>
                    <Check size={16} aria-hidden="true" /> Đã khắc phục
                  </>
                )}
              </button>
              {blocked(i) && <span className="muted small">Tắt bảo trì trước rồi mới chuyển sang Đã khắc phục.</span>}
            </div>
          )}
        </article>
      ))}
    </section>
  )
}

function MaintenanceForm({
  maintenance,
  busy,
  onSave,
  onStop,
}: {
  maintenance: Maintenance | null
  busy: boolean
  onSave: (body: { reason: string; expectedEndAt: string }) => Promise<void>
  onStop: () => void
}) {
  const [reason, setReason] = useState(maintenance?.reason ?? '')
  const overdue = !!maintenance && new Date(maintenance.expectedEndAt) < new Date()
  const [end, setEnd] = useState(
    maintenance && !overdue ? toLocalInput(new Date(maintenance.expectedEndAt)) : inTwoHours,
  )
  const [errors, setErrors] = useState<{ reason?: string; end?: string }>({})

  function submit(e: FormEvent) {
    e.preventDefault()
    const found = {
      ...(!reason.trim() && { reason: 'Nhập lý do bảo trì để giảng viên biết' }),
      ...(!(new Date(end) > new Date()) && { end: 'Chọn thời điểm sau bây giờ' }),
    }
    setErrors(found)
    if (!Object.keys(found).length) void onSave({ reason: reason.trim(), expectedEndAt: new Date(end).toISOString() })
  }

  return (
    <form className="card stack" onSubmit={submit} noValidate>
      <div className="incident-head">
        <h2>Bảo trì chức năng tạo khóa học</h2>
        <span className={maintenance ? 'badge warn' : 'badge ok'}>{maintenance ? 'Đang bảo trì' : 'Đang hoạt động'}</span>
      </div>
      {overdue && <p className="draft-warning">Đã quá giờ dự kiến. Hãy gia hạn, hoặc tắt bảo trì nếu đã sửa xong.</p>}
      <label>
        Lý do
        <input
          value={reason}
          maxLength={500}
          onChange={(e) => setReason(e.target.value)}
          aria-invalid={!!errors.reason}
          aria-describedby={errors.reason && 'mt-reason'}
        />
        {errors.reason && (
          <span id="mt-reason" className="field-error" role="alert">
            {errors.reason}
          </span>
        )}
      </label>
      <label>
        Dự kiến xong lúc
        <input
          type="datetime-local"
          value={end}
          onChange={(e) => setEnd(e.target.value)}
          aria-invalid={!!errors.end}
          aria-describedby={errors.end && 'mt-end'}
        />
        {errors.end && (
          <span id="mt-end" className="field-error" role="alert">
            {errors.end}
          </span>
        )}
      </label>
      <div className="row">
        <button type="submit" className={maintenance ? 'secondary' : 'danger'} disabled={busy}>
          <Wrench size={16} aria-hidden="true" /> {maintenance ? 'Gia hạn / cập nhật' : 'Bật bảo trì'}
        </button>
        {maintenance && (
          <button type="button" className="ok" disabled={busy} onClick={onStop}>
            <Check size={16} aria-hidden="true" /> Đã sửa xong, tắt bảo trì
          </button>
        )}
      </div>
    </form>
  )
}
