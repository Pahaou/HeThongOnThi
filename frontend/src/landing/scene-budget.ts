/** Độ phân giải canvas của cảnh 3D theo loại máy. */
export function sceneDpr(mobile: boolean): [number, number] {
  return mobile ? [1, 1] : [1, 1.5]
}
