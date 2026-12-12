import { Flag } from 'lucide-react'

const OPTIONS = [
  'Việt Nam Dân chủ Cộng hòa',
  'Cộng hòa Xã hội chủ nghĩa Việt Nam',
  'Việt Nam Cộng hòa',
  'Liên bang Đông Dương',
]
const FILLED = new Set([0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12])
const FLAGGED = new Set([7, 12])

/** Phòng thi dựng bằng HTML và lớp CSS thật của ExamTakePage; chỉ để xem, không bấm được. */
export function ExamPreview() {
  return (
    <div className="app-frame" role="img" aria-label="Giao diện phòng thi của QuizAce: câu hỏi, 4 phương án, đồng hồ và bảng chọn câu">
      <div className="app-frame-bar" aria-hidden="true">
        <span />
        <span />
        <span />
        <em>hton · Kỳ thi chính thức: Lịch sử</em>
      </div>
      <div className="app-frame-body" aria-hidden="true">
        <div className="card exam-bar">
          <span>Đã làm 12/40</span>
          <span className="muted small">Đã lưu lúc 09:41</span>
          <span className="clock">⏱ 47:12</span>
          <span className="button">Nộp bài</span>
        </div>
        <nav className="card q-nav">
          {Array.from({ length: 20 }, (_, i) => (
            <a key={i} className={[FILLED.has(i) && 'filled', FLAGGED.has(i) && 'flagged'].filter(Boolean).join(' ') || undefined}>
              {i + 1}
            </a>
          ))}
        </nav>
        <article className="card question-card current">
          <div className="question-meta">
            <strong>Câu 13</strong>
            <span className="flag-btn" aria-pressed="true">
              <Flag size={14} /> Đã đánh dấu
            </span>
          </div>
          <p className="question-content">Cách mạng tháng Tám năm 1945 thành công đã khai sinh nhà nước nào?</p>
          <ul className="answer-list pick">
            {OPTIONS.map((o, j) => (
              <li key={o} className={j === 0 ? 'chosen' : undefined}>
                <span className="choice">
                  <span className="option-letter">{'ABCD'[j]}</span>
                  <span>{o}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="muted small">Phím A–H chọn đáp án · ←/→ chuyển câu · M đánh dấu</p>
        </article>
      </div>
    </div>
  )
}
