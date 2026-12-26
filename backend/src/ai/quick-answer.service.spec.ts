import { detectIntent } from './quick-answer.service';

describe('detectIntent', () => {
  it.each([
    ['Chủ đề nào em yếu?', 'WEAK_TOPICS'],
    ['chu de nao minh yeu nhat', 'WEAK_TOPICS'],
    ['Điểm yếu của em là gì', 'WEAK_TOPICS'],
    ['Phần nào em hay sai?', 'WEAK_TOPICS'],
    ['Câu em hay sai', 'WRONG_QUESTIONS'],
    ['Mình thường làm sai những câu nào?', 'WRONG_QUESTIONS'],
    ['Cho em xem sổ câu sai', 'WRONG_QUESTIONS'],
    ['Kế hoạch ôn tuần này', 'STUDY_PLAN'],
    ['Tuần này em nên ôn gì?', 'STUDY_PLAN'],
    ['Em đã học được bao nhiêu?', 'PROGRESS'],
    ['Mình học đến đâu rồi', 'PROGRESS'],
    ['Tiến độ học của em', 'PROGRESS'],
  ])('%s → %s', (message, intent) => {
    expect(detectIntent(message)).toBe(intent);
  });

  it.each([
    'Thẻ a là gì?',
    'Em yêu thích chủ đề nào thì nên học trước?',
    'Phần này chủ yếu nói về gì hả mình?',
    'Cho em hỏi các yếu tố trong chủ đề này',
    'Câu 3 em chọn A là đúng hay sai?',
    'Vì sao em hay sai câu này?',
    'Lập kế hoạch ôn thi 7 ngày cho môn cơ sở dữ liệu',
    'Phần chứng minh nào kém chặt chẽ?',
    'Em đã học định luật Ôm, điện trở bằng bao nhiêu?',
    `Chủ đề nào em yếu, và ${'giúp em so sánh TCP với UDP '.repeat(4)}`,
  ])('để AI trả lời: %s', (message) => {
    expect(detectIntent(message)).toBeNull();
  });
});
