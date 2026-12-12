// Linh vật cá heo của HTON (tự vẽ). Mặc định là hình trang trí: trình đọc màn hình bỏ qua.
export function Dolphin({ size = 48, className }: { size?: number; className?: string }) {
  return (
    <svg
      className={className ? `dolphin ${className}` : 'dolphin'}
      viewBox="0 0 160 130"
      width={size}
      height={(size * 130) / 160}
      aria-hidden="true"
      focusable="false"
    >
      {/* đuôi hai thùy */}
      <path d="M30 98 C20 92 12 84 2 82 C8 92 12 100 14 106 C8 112 4 120 4 128 C14 122 24 112 34 104 Z" fill="#0284c7" />
      {/* vây lưng, chóp ngả về đuôi */}
      <path d="M96 41 C90 30 80 22 66 20 C72 28 74 38 72 47 Z" fill="#0284c7" />
      {/* thân */}
      <path
        d="M24 104 C30 74 56 46 94 40 C122 36 142 48 143 66 C143 71 141 74 137 76 C143 77 150 79 152 82 C154 86 151 89 146 89 L132 88 C120 94 98 98 78 98 C58 98 42 102 28 106 Z"
        fill="#0ea5e9"
      />
      {/* bụng */}
      <path
        d="M146 89 L132 88 C120 94 98 98 78 98 C58 98 42 102 28 106 C44 92 68 84 96 84 C114 84 126 84 140 85 C144 86 147 87 146 89 Z"
        fill="#e0f7ff"
      />
      {/* vây ngực */}
      <path d="M94 92 C92 102 86 110 76 114 C90 114 100 108 106 94 Z" fill="#0284c7" />
      {/* mắt */}
      <circle cx="118" cy="62" r="7" fill="#0c2a43" />
      <circle cx="120.5" cy="59.5" r="2.4" fill="#fff" />
      {/* má */}
      <ellipse cx="124" cy="76" rx="5" ry="3" fill="#ff8fa3" opacity=".75" />
      {/* miệng cười */}
      <path d="M136 82 Q142 86 149 84" fill="none" stroke="#0c2a43" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  )
}
