import { facebookVerifier } from './facebook-verifier';

describe('facebookVerifier', () => {
  const answers = (debug: object, me: object) =>
    jest
      .spyOn(global, 'fetch')
      .mockImplementation((url) =>
        Promise.resolve(
          Response.json(
            (url as string).includes('debug_token') ? { data: debug } : me,
          ),
        ),
      );
  afterEach(() => jest.restoreAllMocks());
  const fb = facebookVerifier('app', 'secret');

  it('thiếu App Secret thì tắt', () => {
    expect(facebookVerifier('app', undefined).clientId).toBeNull();
    expect(fb.clientId).toBe('app');
  });

  it('nhận token đúng app; từ chối token hết hạn, của app khác hoặc của người khác', async () => {
    const good = { app_id: 'app', is_valid: true, user_id: '1' };
    answers(good, { id: '1', name: 'A', email: 'a@b.c' });
    await expect(fb.verify('t')).resolves.toMatchObject({
      sub: '1',
      email: 'a@b.c',
      emailVerified: true,
    });
    for (const bad of [
      { ...good, app_id: 'khac' },
      { ...good, is_valid: false },
      { ...good, user_id: '2' },
    ]) {
      answers(bad, { id: '1' });
      await expect(fb.verify('t')).rejects.toThrow();
    }
  });
});
