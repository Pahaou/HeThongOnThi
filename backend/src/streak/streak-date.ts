const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Ngày (YYYY-MM-DD) theo giờ Việt Nam, không phụ thuộc múi giờ của máy chủ. */
export const vnDate = (at: Date) =>
  new Date(at.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);

export const vnHour = (at: Date) =>
  new Date(at.getTime() + VN_OFFSET_MS).getUTCHours();

export const addDays = (day: string, n: number) =>
  new Date(Date.parse(day) + n * DAY_MS).toISOString().slice(0, 10);

/** Cột @db.Date của Prisma nhận/trả Date lúc 00:00 UTC */
export const toDbDate = (day: string) => new Date(day);
export const fromDbDate = (d: Date) => d.toISOString().slice(0, 10);

/** Mốc lớn lên của san hô, tính bằng ngày trong chuỗi (khớp frontend/src/lib/coral.ts) */
export const CORAL_STAGES: [days: number, name: string][] = [
  [1, 'Hạt giống'],
  [20, 'Nảy mầm'],
  [50, 'San hô nhỏ'],
  [100, 'San hô có nhánh'],
  [150, 'San hô nhiều nhánh'],
  [200, 'San hô lớn'],
  [250, 'San hô rực rỡ'],
  [300, 'San hô khổng lồ'],
];

/** Từ các ngày đã học (tăng dần, không trùng): chuỗi kết thúc ở ngày cuối và chuỗi dài nhất. */
export function summarize(days: string[]) {
  let current = 0;
  let longest = 0;
  days.forEach((day, i) => {
    current = i > 0 && addDays(days[i - 1], 1) === day ? current + 1 : 1;
    longest = Math.max(longest, current);
  });
  return { current, longest };
}
