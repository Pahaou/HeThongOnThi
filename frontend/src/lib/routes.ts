/** Trang đăng nhập/đăng ký tự vẽ toàn màn hình: không header, chân trang, popup mời đăng ký */
export const isAuthPage = (pathname: string) => pathname === '/login' || pathname === '/register'
