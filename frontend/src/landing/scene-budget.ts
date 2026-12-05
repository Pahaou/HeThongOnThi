/** Ngân sách cảnh 3D theo máy: số hạt bụi sáng và độ phân giải canvas. */
export function particleCount(opts: {
  reducedMotion: boolean
  cores?: number
  memoryGb?: number
  mobile: boolean
}): number {
  if (opts.reducedMotion) return 0
  // Không biết (trình duyệt không báo) thì không coi là máy yếu
  if ((opts.cores !== undefined && opts.cores <= 4) || (opts.memoryGb !== undefined && opts.memoryGb <= 4)) return 0
  return opts.mobile ? 400 : 1500
}

export function sceneDpr(mobile: boolean): [number, number] {
  return mobile ? [1, 1] : [1, 1.5]
}
