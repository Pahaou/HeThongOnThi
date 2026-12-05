import test from 'node:test'
import assert from 'node:assert/strict'
import { isTypingTarget, isWarningTime, nextQuestionIndex, optionIndexForKey } from './exam-keys.ts'

test('optionIndexForKey: chữ và số trong phạm vi', () => {
  assert.equal(optionIndexForKey('b', 4), 1)
  assert.equal(optionIndexForKey('H', 8), 7)
  assert.equal(optionIndexForKey('3', 4), 2)
})

test('optionIndexForKey: ngoài số phương án hoặc không phải phím chọn thì null', () => {
  assert.equal(optionIndexForKey('g', 4), null)
  assert.equal(optionIndexForKey('5', 4), null)
  assert.equal(optionIndexForKey('0', 8), null)
  assert.equal(optionIndexForKey('x', 8), null)
  assert.equal(optionIndexForKey('Enter', 8), null)
})

test('nextQuestionIndex kẹp trong [0, total-1]', () => {
  assert.equal(nextQuestionIndex(0, 'ArrowLeft', 10), 0)
  assert.equal(nextQuestionIndex(9, 'ArrowRight', 10), 9)
  assert.equal(nextQuestionIndex(4, 'ArrowRight', 10), 5)
  assert.equal(nextQuestionIndex(4, 'ArrowLeft', 10), 3)
})

const el = (tagName: string, type = '', isContentEditable = false) => ({ tagName, type, isContentEditable }) as unknown as Element

test('isTypingTarget', () => {
  assert.equal(isTypingTarget(el('TEXTAREA')), true)
  assert.equal(isTypingTarget(el('INPUT', 'text')), true)
  assert.equal(isTypingTarget(el('INPUT', 'password')), true)
  assert.equal(isTypingTarget(el('SELECT')), true)
  assert.equal(isTypingTarget(el('DIV', '', true)), true)
  assert.equal(isTypingTarget(el('INPUT', 'radio')), false)
  assert.equal(isTypingTarget(el('INPUT', 'checkbox')), false)
  assert.equal(isTypingTarget(null), false)
})

test('isWarningTime: ngưỡng 5 phút', () => {
  assert.equal(isWarningTime(300), true)
  assert.equal(isWarningTime(301), false)
})
