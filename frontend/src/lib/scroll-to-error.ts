/** Dùng làm ref của dòng lỗi ở đầu trang: bấm ở cuối danh sách dài vẫn thấy lỗi. */
export function scrollToError(el: HTMLElement | null) {
  el?.scrollIntoView({ block: 'center' })
}
