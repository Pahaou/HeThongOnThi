import { accuracy, masteryLevel, RECENT_ANSWERS } from './mastery';

describe('mastery', () => {
  it('chưa đủ 5 câu thì chưa xếp mức', () => {
    expect(masteryLevel(4, 4)).toBe('NOT_ENOUGH');
    expect(masteryLevel(0, 0)).toBe('NOT_ENOUGH');
  });

  it('xếp mức theo ngưỡng 80% và 50%', () => {
    expect(masteryLevel(8, 10)).toBe('STRONG');
    expect(masteryLevel(7, 10)).toBe('FAIR');
    expect(masteryLevel(5, 10)).toBe('FAIR');
    expect(masteryLevel(4, 10)).toBe('WEAK');
  });

  it('trên cửa sổ 20 câu gần nhất: 16 đúng là mạnh, 10 là khá, 9 là yếu', () => {
    expect(RECENT_ANSWERS).toBe(20);
    expect(masteryLevel(16, RECENT_ANSWERS)).toBe('STRONG');
    expect(masteryLevel(15, RECENT_ANSWERS)).toBe('FAIR');
    expect(masteryLevel(10, RECENT_ANSWERS)).toBe('FAIR');
    expect(masteryLevel(9, RECENT_ANSWERS)).toBe('WEAK');
  });

  it('tỉ lệ đúng làm tròn 2 chữ số, chưa làm thì null', () => {
    expect(accuracy(2, 3)).toBe(0.67);
    expect(accuracy(0, 0)).toBeNull();
  });
});
