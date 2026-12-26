/** Chọn vai trò khi tạo tài khoản; không có Quản trị, server cũng từ chối. */
export function RoleChoice() {
  return (
    <fieldset className="role-choice">
      <legend>
        Bạn là <span className="req">*</span>
      </legend>
      <label>
        <input type="radio" name="role" value="STUDENT" required />
        <span>
          Học viên <small>Dùng được ngay</small>
        </span>
      </label>
      <label>
        <input type="radio" name="role" value="INSTRUCTOR" required />
        <span>
          Giảng viên <small>Chờ quản trị viên duyệt</small>
        </span>
      </label>
    </fieldset>
  )
}
