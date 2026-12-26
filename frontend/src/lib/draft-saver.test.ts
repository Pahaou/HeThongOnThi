import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { DraftSaver, emptyLesson, lessonErrors, readLocal, type DraftContent, type DraftStatus } from './draft-saver.ts'

let full = false
beforeEach(() => {
  full = false
  const m = new Map<string, string>()
  ;(globalThis as unknown as { localStorage: unknown }).localStorage = {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (full) throw new Error('đầy')
      m.set(k, v)
    },
    removeItem: (k: string) => void m.delete(k),
  }
})

const content = (title: string): DraftContent => ({ title, description: '', level: null, chapters: [] })

function setup(put: (version: number, c: DraftContent) => Promise<{ version: number }>) {
  const seen: DraftStatus[] = []
  const saver = new DraftSaver('u', { id: 'd' }, 0, (s) => seen.push(s), {
    put: (_m, v, c) => put(v, c),
    get: async () => ({ version: 7 }),
    remove: async () => undefined,
  })
  return { saver, seen }
}

test('lưu được thì xóa bản tạm; gõ thêm lúc đang gửi thì gửi tiếp bản mới nhất', async () => {
  const sent: [number, string][] = []
  const { saver, seen } = setup(async (v, c) => {
    sent.push([v, (c as { title: string }).title])
    if (sent.length === 1) saver.change(content('b'))
    return { version: v + 1 }
  })
  saver.change(content('a'))
  assert.ok(readLocal('u', 'd'))
  assert.equal(await saver.flush(), true)
  saver.leave()
  assert.deepEqual(sent, [[0, 'a'], [1, 'b']])
  assert.equal(readLocal('u', 'd'), null)
  assert.equal(seen.at(-1), 'saved')
})

test('server lỗi: giữ trên trình duyệt, lần sau gửi được thì dọn', async () => {
  let down = true
  const { saver } = setup(async (v) => {
    if (down) throw new TypeError('fetch failed')
    return { version: v + 1 }
  })
  saver.change(content('a'))
  assert.equal(await saver.flush(), false)
  assert.equal(saver.status, 'local')
  assert.equal((readLocal('u', 'd')!.content as { title: string }).title, 'a')
  down = false
  assert.equal(await saver.flush(), true)
  saver.leave()
  assert.equal(readLocal('u', 'd'), null)
})

test('cả trình duyệt cũng không lưu được thì báo lost', async () => {
  full = true
  const { saver } = setup(async () => {
    throw new TypeError('fetch failed')
  })
  saver.change(content('a'))
  await saver.flush()
  saver.leave()
  assert.equal(saver.status, 'lost')
})

test('xung đột: không tự ghi đè, chỉ ghi khi người dùng chọn giữ bản đang mở', async () => {
  const versions: number[] = []
  const { saver } = setup(async (v) => {
    versions.push(v)
    if (v !== 7) throw Object.assign(new Error('x'), { code: 'DRAFT_CONFLICT' })
    return { version: 8 }
  })
  saver.change(content('a'))
  assert.equal(await saver.flush(), false)
  saver.change(content('b'))
  assert.equal(saver.status, 'conflict')
  await saver.overwrite()
  saver.leave()
  assert.deepEqual(versions, [0, 7])
  assert.equal(saver.status, 'saved')
})

test('lessonErrors báo đúng ô', () => {
  assert.deepEqual(Object.keys(lessonErrors(emptyLesson())), ['title'])
  const video = { ...emptyLesson(), title: 'A', type: 'VIDEO' as const }
  assert.deepEqual(Object.keys(lessonErrors({ ...video, videoUrl: 'abc' })), ['videoUrl'])
  assert.deepEqual(lessonErrors({ ...video, videoUrl: 'https://youtu.be/x' }), {})
})
