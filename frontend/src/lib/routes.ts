/** Trang đăng nhập/đăng ký tự vẽ toàn màn hình: không header, chân trang, popup mời đăng ký */
export const isAuthPage = (pathname: string) => pathname === '/login' || pathname === '/register'

export const isExamTake = (path: string) => /^\/exams\/[^/]+\/take$/.test(path)

/** Đang làm bài (thi, luyện tập, thích ứng): không chen nhắc nhở, cảnh nền dịu đi */
export const isWorking = (path: string) => isExamTake(path) || /^\/practice\/|\/adaptive$/.test(path)
