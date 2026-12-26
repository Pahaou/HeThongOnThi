import { createContext, useContext } from 'react'

export interface Streak {
  today: string
  current: number
  longest: number
  studiedToday: boolean
  week: { date: string; studied: boolean }[]
  remindEnabled: boolean
  remindHour: number
}

/** Phát sau khi gọi API hoàn thành bài (xem lib/api.ts), để chuỗi tải lại */
export const ACTIVITY_EVENT = 'hton:activity'

export const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']

export const StreakContext = createContext<{ streak: Streak | null; setStreak: (s: Streak) => void }>({
  streak: null,
  setStreak: () => {},
})

/** streak là null khi không phải học viên hoặc chưa tải xong */
export const useStreak = () => useContext(StreakContext)
