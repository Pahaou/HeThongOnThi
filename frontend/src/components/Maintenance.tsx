import { Wrench } from 'lucide-react'
import { Link } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { formatDateTime, useMaintenance, type Maintenance } from '../lib/incidents'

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

/** Hết giờ dự kiến mà chưa tắt bảo trì: nhắc admin ở mọi trang, hệ thống không tự mở lại. */
export function MaintenanceReminder() {
  const { user } = useAuth()
  const { maintenance } = useMaintenance(user?.role === 'ADMIN')
  if (!maintenance || new Date(maintenance.expectedEndAt) > new Date()) return null
  return (
    <div className="maintenance-notice" role="alert">
      <strong>
        <Wrench size={18} aria-hidden="true" /> Bảo trì tạo khóa học đã quá giờ dự kiến (
        {formatDateTime(maintenance.expectedEndAt)})
      </strong>
      <p>
        Chức năng vẫn đang đóng. <Link to="/admin/incidents">Mở trang Sự cố</Link> để gia hạn, hoặc tắt bảo trì nếu đã sửa
        xong.
      </p>
    </div>
  )
}
