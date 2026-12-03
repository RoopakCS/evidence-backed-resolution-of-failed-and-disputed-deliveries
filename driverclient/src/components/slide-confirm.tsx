import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { ArrowRight, Check, LoaderCircle } from 'lucide-react'

export function SlideConfirm({ label, disabled, busy, onConfirm }: {
  label: string
  disabled: boolean
  busy: boolean
  onConfirm: () => void
}) {
  const track = useRef<HTMLDivElement>(null)
  const gesture = useRef<{ pointerId: number; start: number; distance: number; maximum: number } | null>(null)
  const committed = useRef(false)
  const [position, setPosition] = useState(0)
  const [finished, setFinished] = useState(false)

  function confirm() {
    if (disabled || busy || committed.current) return
    committed.current = true
    setFinished(true)
    navigator.vibrate?.(35)
    onConfirm()
  }
  function start(event: PointerEvent<HTMLButtonElement>) {
    if (disabled || busy || finished || !event.isPrimary || event.button !== 0) return
    const maximum = (track.current?.clientWidth ?? 0) - event.currentTarget.offsetWidth - 8
    if (maximum <= 0) return
    gesture.current = { pointerId: event.pointerId, start: event.clientX, distance: 0, maximum }
    setPosition(0)
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function move(event: PointerEvent<HTMLButtonElement>) {
    const current = gesture.current
    if (!current || current.pointerId !== event.pointerId) return
    current.distance = Math.max(0, Math.min(current.maximum, event.clientX - current.start))
    setPosition(current.distance / current.maximum * 100)
  }
  function end(event: PointerEvent<HTMLButtonElement>) {
    const current = gesture.current
    if (!current || current.pointerId !== event.pointerId) return
    gesture.current = null
    if (current.distance >= current.maximum * .96) { setPosition(100); confirm() }
    else setPosition(0)
  }
  function cancel() { gesture.current = null; if (!committed.current) setPosition(0) }
  function keyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (disabled || busy || finished) return
    if (['ArrowRight', 'ArrowLeft', 'Home', 'End', 'Enter', ' '].includes(event.key)) event.preventDefault()
    if (event.key === 'ArrowRight') setPosition(value => Math.min(100, value + 10))
    if (event.key === 'ArrowLeft') setPosition(value => Math.max(0, value - 10))
    if (event.key === 'Home' || event.key === 'Escape') setPosition(0)
    if (event.key === 'End') setPosition(100)
    if ((event.key === 'Enter' || event.key === ' ') && position === 100) confirm()
  }
  const displayLabel = busy ? 'Submitting…' : finished ? 'Confirmed' : label
  return <div className="slide-confirm-group">
    <div className="slide-confirm" ref={track} data-disabled={disabled || busy} data-completed={finished}>
      <div className="slide-fill" style={{ width: `${position}%` }} />
      <span className="slide-label" aria-hidden="true">{displayLabel}</span>
      <div className="absolute inset-0 pointer-events-none" style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }} aria-hidden="true">
        <span className="slide-label slide-label-filled">{displayLabel}</span>
      </div>
      <button type="button" role="slider" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(position)} aria-valuetext={finished ? 'Confirmed' : `${Math.round(position)} percent. Drag to the end to confirm.`} aria-describedby="slide-help" aria-disabled={disabled || busy || finished}
        onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={cancel} onLostPointerCapture={cancel} onKeyDown={keyDown}
        style={{ left: `calc(4px + (100% - 56px) * ${position / 100})` }}>
        {busy ? <LoaderCircle className="animate-spin" /> : finished ? <Check /> : <ArrowRight />}
      </button>
    </div>
    <p id="slide-help" className="muted slide-help">Drag the handle fully right, then release. Keyboard: use arrow keys or End, then Enter to confirm.</p>
  </div>
}
