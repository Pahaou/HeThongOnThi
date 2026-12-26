import type { SocialProfile, SocialVerifier } from './social-verifier';

export const FACEBOOK_VERIFIER = Symbol('FACEBOOK_VERIFIER');

const GRAPH = 'https://graph.facebook.com/v27.0';

async function graph<T>(path: string, params: Record<string, string>) {
  const res = await fetch(`${GRAPH}/${path}?${new URLSearchParams(params)}`, {
    signal: AbortSignal.timeout(10_000),
  });
  // Không đưa URL vào lỗi: URL chứa token và App Secret
  if (!res.ok) throw new Error(`Facebook trả ${res.status}`);
  return (await res.json()) as T;
}

/** Thiếu App ID hoặc App Secret thì tắt. App Secret chỉ dùng ở server. */
export function facebookVerifier(
  appId: string | undefined,
  secret: string | undefined,
): SocialVerifier {
  return {
    clientId: appId && secret ? appId : null,
    async verify(token): Promise<SocialProfile> {
      // Token phải do đúng app này cấp, nếu không app khác có thể mượn token của người dùng để đăng nhập
      const { data } = await graph<{
        data: { app_id?: string; is_valid?: boolean; user_id?: string };
      }>('debug_token', {
        input_token: token,
        access_token: `${appId}|${secret}`,
      });
      if (!data.is_valid || data.app_id !== appId || !data.user_id) {
        throw new Error('Token Facebook không hợp lệ');
      }
      const me = await graph<{
        id: string;
        name?: string;
        email?: string;
        picture?: { data?: { url?: string; is_silhouette?: boolean } };
      }>('me', {
        fields: 'id,name,email,picture.width(512).height(512)',
        access_token: token,
      });
      if (me.id !== data.user_id) throw new Error('Token Facebook không khớp');
      const picture = me.picture?.data;
      return {
        sub: me.id,
        email: me.email,
        // Facebook chỉ trả email khi có email dùng được
        emailVerified: !!me.email,
        name: me.name,
        picture: picture?.is_silhouette ? undefined : picture?.url,
      };
    },
    // URL lấy từ Graph API, không phải do người dùng gửi lên
    async picture(url) {
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`Facebook trả ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    },
  };
}
