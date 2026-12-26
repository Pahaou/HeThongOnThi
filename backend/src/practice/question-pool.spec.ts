import { refersToOtherOptions } from './question-pool';

describe('refersToOtherOptions', () => {
  it.each([
    'Cả A và B đúng',
    'Cả A và B đều đúng.',
    'a, b và c',
    'Đáp án A hoặc C',
    'Cả ba câu a, b, c đều đúng',
    'Tất cả các phương án trên',
    'Không có đáp án nào ở trên.',
    'Tất cả đều sai',
    'Không có phương án nào đúng.',
    'Cả hai phương án trên.',
  ])('giữ thứ tự: %s', (s) => expect(refersToOtherOptions(s)).toBe(true));

  it.each([
    'Cả nước.',
    'A',
    'Cải cách và mở cửa',
    'CH₃COONa và C₂H₅OH.',
    'Tất cả các loài đều dùng chung một bộ mã di truyền.',
    'cả hai loài đều có lợi.',
    'Cảnh cáo',
  ])('vẫn đảo: %s', (s) => expect(refersToOtherOptions(s)).toBe(false));
});
