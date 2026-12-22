import { useSyncExternalStore } from 'react'

export interface PendingField {
  readonly element: HTMLElement
  readonly commit: () => void
}

let pending: PendingField | null = null
const listeners = new Set<() => void>()

function onPointerDown(event: PointerEvent): void {
  if (pending !== null && event.target !== pending.element) {
    pending.commit()
  }
}

function setPending(next: PendingField | null): void {
  pending = next
  if (next === null) {
    window.removeEventListener('pointerdown', onPointerDown, true)
  } else {
    window.addEventListener('pointerdown', onPointerDown, true)
  }
  listeners.forEach((listener) => listener())
}

export function holdPendingField(field: PendingField): void {
  if (pending === field) {
    return
  }
  pending?.commit()
  setPending(field)
}

export function releasePendingField(field: PendingField | null): void {
  if (field !== null && pending === field) {
    setPending(null)
  }
}

export function commitPendingField(): void {
  pending?.commit()
}

export function isFieldPending(): boolean {
  return pending !== null
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useFieldPending(): boolean {
  return useSyncExternalStore(subscribe, isFieldPending)
}
