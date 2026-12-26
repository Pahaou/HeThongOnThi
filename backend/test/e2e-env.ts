// Hàng đợi riêng cho e2e: backend dev đang chạy cùng Redis sẽ không lấy mất job chấm bài của test
process.env.QUEUE_PREFIX ??= 'hton-e2e';
// Token thật đã tiêu trên DB dev không được làm test AI rơi vào dự phòng
process.env.AI_DAILY_TOKEN_BUDGET ??= '1000000000';
// Test không bao giờ gọi AI thật: spec nào cần AI thì thay AI_CLIENT bằng FakeAi
process.env.GEMINI_API_KEY = '';
// Test không gửi email thật
process.env.SMTP_HOST = '';
