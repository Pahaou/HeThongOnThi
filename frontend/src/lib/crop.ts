/** Kích thước ảnh sau khi phủ kín khung vuông cạnh `box` rồi phóng to `zoom` lần. */
export function coverSize(w: number, h: number, box: number, zoom: number) {
  const scale = (box / Math.min(w, h)) * zoom
  return { w: w * scale, h: h * scale }
}

/** Giữ độ lệch so với tâm trong giới hạn để ảnh luôn phủ kín khung. */
export function clampOffset(offset: number, size: number, box: number) {
  const max = (size - box) / 2
  return Math.max(-max, Math.min(max, offset))
}
