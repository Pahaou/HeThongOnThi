export interface SocialProfile {
  sub: string;
  email?: string;
  emailVerified: boolean;
  name?: string;
  picture?: string;
}

/** Xác minh token đăng nhập của Google hoặc Facebook; e2e thay bằng bản giả */
export interface SocialVerifier {
  /** null: chưa cấu hình, tắt cách đăng nhập này */
  readonly clientId: string | null;
  verify(token: string): Promise<SocialProfile>;
  /** Tải ảnh đại diện; ném lỗi khi không lấy được */
  picture(url: string): Promise<Buffer>;
}
