/**
 * Chuẩn hóa nội dung câu hỏi để so trùng: chữ thường, Unicode NFC, bỏ dấu câu
 * và khoảng trắng thừa. Giữ dấu tiếng Việt vì "bàn" và "bán" là hai câu khác nhau.
 */
export function normalizeContent(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}
