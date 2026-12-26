import { summarize, vnDate, vnHour } from './streak-date';

describe('streak-date', () => {
  it('23:59 và 00:01 giờ Việt Nam là hai ngày khác nhau', () => {
    expect(vnDate(new Date('2026-03-01T16:59:00Z'))).toBe('2026-03-01');
    expect(vnDate(new Date('2026-03-01T17:01:00Z'))).toBe('2026-03-02');
    expect(vnHour(new Date('2026-03-01T17:01:00Z'))).toBe(0);
  });

  it('tính chuỗi hiện tại và kỷ lục, qua được ranh giới tháng', () => {
    expect(summarize([])).toEqual({ current: 0, longest: 0 });
    expect(summarize(['2026-02-28', '2026-03-01'])).toEqual({
      current: 2,
      longest: 2,
    });
    expect(
      summarize(['2026-03-01', '2026-03-02', '2026-03-03', '2026-03-05']),
    ).toEqual({ current: 1, longest: 3 });
  });
});
