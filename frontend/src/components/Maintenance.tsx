import { Wrench } from 'lucide-react'
import { formatDateTime, type Maintenance } from '../lib/incidents'

export function MaintenanceNotice({ maintenance }: { maintenance: Maintenance }) {
  const overdue = new Date(maintenance.expectedEndAt) < new Date()
  return (
    <div className="maintenance-notice" role="status">
      <strong>
        <Wrench size={18} aria-hidden="true" /> Chức năng tạo khóa học đang bảo trì
      </strong>
      <p>Lý do: {maintenance.reason}</p>
      <p>
        {overdue
          ? 'Việc bảo trì kéo dài hơn dự kiến, admin đang xử lý.'
          : `Dự kiến xong lúc ${formatDateTime(maintenance.expectedEndAt)}.`}{' '}
        Bạn vẫn soạn và lưu nháp được, khi mở lại chỉ cần bấm tạo khóa học.
      </p>
    </div>
  )
}
