import { useSyncExternalStore } from 'react'

const KEY = 'hton-effects'
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
const listeners = new Set<() => void>()

/** Người dùng chọn tắt/bật; chưa chọn thì theo thiết bị */
const enabled = () => {
  const saved = localStorage.getItem(KEY)
  return saved ? saved === 'on' : !reduced.matches
}

export function setEffects(on: boolean) {
  localStorage.setItem(KEY, on ? 'on' : 'off')
  listeners.forEach((l) => l())
}

export const useEffectsOn = () =>
  useSyncExternalStore((l) => {
    listeners.add(l)
    reduced.addEventListener('change', l)
    return () => {
      listeners.delete(l)
      reduced.removeEventListener('change', l)
    }
  }, enabled)
