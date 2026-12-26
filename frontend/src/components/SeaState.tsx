import type { ReactNode } from 'react'
import { Mascot } from './Mascot'

/** Cảnh minh họa cho lúc đang tải, trống hoặc lỗi */
export function SeaState({ kind = 'loading', children }: { kind?: 'loading' | 'empty' | 'error'; children?: ReactNode }) {
  return (
    <div className={`sea-state ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      <span className="sea-state-scene" aria-hidden="true">
        <Mascot size={kind === 'loading' ? 72 : 96} pose={kind === 'empty' ? 'read' : kind === 'error' ? 'wave' : 'swim'} />
        <i />
        <i />
        <i />
      </span>
      <p className={kind === 'error' ? 'error' : 'muted'}>{children ?? 'Đang tải...'}</p>
    </div>
  )
}
