import { OAuth2Client } from 'google-auth-library';

export interface GoogleProfile {
  sub: string;
  email?: string;
  emailVerified: boolean;
  name?: string;
}

/** Xác minh ID token của Google Identity Services; e2e thay bằng bản giả */
export interface GoogleVerifier {
  /** null: chưa đặt GOOGLE_CLIENT_ID, tắt đăng nhập Google */
  readonly clientId: string | null;
  verify(idToken: string): Promise<GoogleProfile>;
}

export const GOOGLE_VERIFIER = Symbol('GOOGLE_VERIFIER');

export function googleVerifier(clientId: string | undefined): GoogleVerifier {
  const client = new OAuth2Client();
  return {
    clientId: clientId || null,
    async verify(idToken) {
      // Kiểm chữ ký, hạn dùng, issuer và audience
      const ticket = await client.verifyIdToken({
        idToken,
        audience: clientId,
      });
      const p = ticket.getPayload();
      if (!p) throw new Error('ID token không có payload');
      return {
        sub: p.sub,
        email: p.email,
        emailVerified: p.email_verified === true,
        name: p.name,
      };
    },
  };
}
