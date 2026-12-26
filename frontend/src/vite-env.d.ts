/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Gốc backend khi khác origin với frontend; bỏ trống = cùng origin */
  readonly VITE_API_URL?: string
}
