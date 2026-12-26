import { Clock } from 'lucide-react'
import { Link } from 'react-router'
import { BannerSlider } from '../components/BannerSlider'
import { Mascot } from '../components/Mascot'

/** Ba chặng: học → ôn → thi, mỗi chặng một tư thế cá heo; nội dung theo tính năng thật */
const STAGES = [
  { zone: 'Thư viện Ngọc Trai', title: '1. Học', pose: 'read', text: 'Bài học theo chương, có cá heo AI giải thích khi bạn vướng.' },
  { zone: 'Trường Huấn luyện', title: '2. Ôn', pose: 'swim', text: 'Luyện theo chủ đề, sổ câu sai tự ghi lại chỗ hay nhầm, AI soạn bộ câu theo điểm yếu.' },
  { zone: 'Đấu trường', title: '3. Thi', pose: 'jump', text: 'Thi thử như thật, có điểm và lời giải ngay khi nộp bài, AI nhận xét và gợi ý ôn tiếp.' },
] as const

const SAMPLE_OPTIONS = ['(2; +∞)', '(−∞; +∞)', '(−∞; 2)', '(0; 4)']

export function LandingPage() {
  return (
    <div className="landing bare">
      <h1 className="sr-only">QuizAce – Vương quốc Cá Heo</h1>
      {/* Banner ở trên, bên dưới là khoảng nước trống cho cá heo bơi (ocean/DolphinCanvas) */}
      <section className="landing-hero">
        <BannerSlider />
        <div className="landing-dolphin" data-dolphin-zone aria-hidden="true" />
      </section>

      <section className="landing-arena" aria-labelledby="arena-title">
        <div className="landing-arena-grid">
          <div>
            <p className="arena-tag">Đấu trường Thủy Cung</p>
            <h2 id="arena-title">Phòng thi chỉ có câu hỏi và đồng hồ</h2>
            <p>
              Không bong bóng, không cá bơi, không âm thanh. Khi vào làm bài, mọi thứ lặng xuống để bạn tập trung; mỗi lựa chọn được
              lưu ngay, thi trên điện thoại cũng được giám sát như trên máy tính.
            </p>
            <Link className="button pearl" to="/exams">Xem các kỳ thi</Link>
          </div>
          {/* Mẫu câu hỏi chỉ để xem */}
          <div className="card arena-sample" aria-hidden="true">
            <div className="arena-sample-top">
              <span>Câu 3 / 40</span>
              <b>
                <Clock size={16} /> 38:12
              </b>
            </div>
            <p>Hàm số y = x² − 4x + 5 nghịch biến trên khoảng nào?</p>
            <ul>
              {SAMPLE_OPTIONS.map((o, i) => (
                <li key={o} className="exam-option" aria-checked={i === 2}>
                  <b>{'ABCD'[i]}</b>
                  {o}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="landing-steps" aria-labelledby="steps-title">
        <h2 id="steps-title">Ba chặng bơi tới đích</h2>
        <div className="landing-steps-track">
          <svg viewBox="0 0 900 40" preserveAspectRatio="none" aria-hidden="true">
            <path
              d="M0 20 Q75 0 150 20 T300 20 T450 20 T600 20 T750 20 T900 20"
              fill="none"
              stroke="var(--input)"
              strokeWidth="3"
              strokeDasharray="2 9"
              strokeLinecap="round"
            />
          </svg>
          <ol>
            {STAGES.map((st) => (
              <li key={st.title} className="card-pearl landing-step">
                <Mascot size={96} pose={st.pose} />
                <p className="zone-tag">{st.zone}</p>
                <h3>{st.title}</h3>
                <p>{st.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  )
}
