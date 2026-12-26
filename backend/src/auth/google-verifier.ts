import { OAuth2Client } from 'google-auth-library';
import type { SocialVerifier } from './social-verifier';

export const GOOGLE_VERIFIER = Symbol('GOOGLE_VERIFIER');

export function googleVerifier(clientId: string | undefined): SocialVerifier {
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
        picture: p.picture,
      };
    },
    async picture(url) {
      const { protocol, hostname } = new URL(url);
      if (protocol !== 'https:' || !hostname.endsWith('.googleusercontent.com'))
        throw new Error('Ảnh không nằm trên máy chủ Google');
      const res = await fetch(url, {
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) throw new Error(`Google trả ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    },
  };
}
