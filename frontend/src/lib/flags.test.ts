import test from 'node:test'
import assert from 'node:assert/strict'
import { clearFlags, loadFlags, saveFlags } from './flags.ts'

function fakeStorage() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
}

test('lưu rồi tải lại ra đúng tập', () => {
  ;(globalThis as unknown as { sessionStorage: unknown }).sessionStorage = fakeStorage()
  saveFlags('e1', new Set(['q1', 'q3']))
  assert.deepEqual(loadFlags('e1'), new Set(['q1', 'q3']))
  assert.deepEqual(loadFlags('e2'), new Set())
})

test('dữ liệu hỏng thì trả Set rỗng', () => {
  const s = fakeStorage()
  ;(globalThis as unknown as { sessionStorage: unknown }).sessionStorage = s
  s.setItem('hton-flags:e1', '{bad')
  assert.deepEqual(loadFlags('e1'), new Set())
})

test('storage ném lỗi: load trả rỗng, save không ném', () => {
  const boom = () => {
    throw new Error('denied')
  }
  ;(globalThis as unknown as { sessionStorage: unknown }).sessionStorage = { getItem: boom, setItem: boom }
  assert.deepEqual(loadFlags('e1'), new Set())
  assert.doesNotThrow(() => saveFlags('e1', new Set(['q1'])))
})

test('clearFlags xóa đánh dấu của kỳ thi, không ném khi storage lỗi', () => {
  const m = new Map<string, string>()
  ;(globalThis as unknown as { sessionStorage: unknown }).sessionStorage = {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  }
  saveFlags('e1', new Set(['q1']))
  clearFlags('e1')
  assert.deepEqual(loadFlags('e1'), new Set())
  ;(globalThis as unknown as { sessionStorage: unknown }).sessionStorage = {
    removeItem: () => {
      throw new Error('denied')
    },
  }
  assert.doesNotThrow(() => clearFlags('e1'))
})
