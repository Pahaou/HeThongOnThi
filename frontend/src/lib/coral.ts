/** Mốc lớn lên của san hô theo chuỗi ngày học (khớp CORAL_STAGES ở server) */
export const CORAL_STAGES: { days: number; name: string }[] = [
  { days: 1, name: 'Hạt giống' },
  { days: 20, name: 'Nảy mầm' },
  { days: 50, name: 'San hô nhỏ' },
  { days: 100, name: 'San hô có nhánh' },
  { days: 150, name: 'San hô nhiều nhánh' },
  { days: 200, name: 'San hô lớn' },
  { days: 250, name: 'San hô rực rỡ' },
  { days: 300, name: 'San hô khổng lồ' },
]

/** stage: mốc đang ở; growth: đã đi được bao nhiêu phần tới mốc sau (0–1); left: số ngày còn lại, null khi đã ở mốc cuối. */
export function coralOf(days: number) {
  const stage = Math.max(0, CORAL_STAGES.filter((s) => days >= s.days).length - 1)
  const next = CORAL_STAGES[stage + 1]
  if (!next) return { stage, name: CORAL_STAGES[stage].name, growth: 1, left: null }
  const from = CORAL_STAGES[stage].days
  return {
    stage,
    name: CORAL_STAGES[stage].name,
    growth: Math.max(0, (days - from) / (next.days - from)),
    left: next.days - days,
  }
}
