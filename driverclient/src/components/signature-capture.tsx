import { useRef, useState, type PointerEvent } from 'react'
import { Button } from '@/components/ui/button'
import { createClientId } from '@/lib/client-id'
import type { CapturedPhoto } from '@/lib/attempt-draft'
import { PhotoPreview } from './camera-capture'

export function SignatureCapture({ value, onSave, onClear, disabled }: {
  value?: CapturedPhoto; onSave: (capture: CapturedPhoto) => void; onClear: () => void; disabled: boolean
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const strokes = useRef(0)
  const distance = useRef(0)
  const previous = useRef({ x: 0, y: 0 })
  const [ink, setInk] = useState(false)
  const [saving, setSaving] = useState(false)
  function point(event: PointerEvent<HTMLCanvasElement>) {
    const bounds = event.currentTarget.getBoundingClientRect()
    return { x: (event.clientX - bounds.left) * 600 / bounds.width, y: (event.clientY - bounds.top) * 240 / bounds.height }
  }
  function start(event: PointerEvent<HTMLCanvasElement>) {
    if (disabled || saving) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drawing.current = true; previous.current = point(event); strokes.current++
  }
  function move(event: PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current || disabled || saving) return
    const next = point(event), ctx = event.currentTarget.getContext('2d')!
    ctx.strokeStyle = getComputedStyle(event.currentTarget).color
    ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(previous.current.x, previous.current.y); ctx.lineTo(next.x, next.y); ctx.stroke()
    distance.current += Math.hypot(next.x - previous.current.x, next.y - previous.current.y)
    previous.current = next; setInk(distance.current >= 30)
  }
  async function save() {
    if (!ink || disabled || saving) return
    setSaving(true)
    try {
      const blob = await new Promise<Blob | null>(resolve => canvas.current!.toBlob(resolve, 'image/png'))
      if (!blob) return
      const id = createClientId()
      onSave({ id, file: new File([blob], id + '.png', { type: 'image/png' }), capturedAt: new Date().toISOString(), strokeCount: strokes.current })
    } finally { setSaving(false) }
  }
  function clear() {
    canvas.current?.getContext('2d')?.clearRect(0, 0, 600, 240)
    strokes.current = 0; distance.current = 0; setInk(false); onClear()
  }
  return <section className="soft-panel"><div className="signature-panel"><h2>Recipient signature</h2><p className="muted">Ask the recipient to sign with their finger. Review and save the signature.</p>
    {value ? <PhotoPreview photo={value} /> : <canvas ref={canvas} width={600} height={240} aria-label="Recipient signature area" className="signature-canvas" onPointerDown={start} onPointerMove={move} onPointerUp={() => { drawing.current = false }} onPointerCancel={() => { drawing.current = false }} />}
    <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={disabled || saving} onClick={clear}>Clear signature</Button>{!value && <Button disabled={!ink || disabled || saving} onClick={() => void save()}>Save signature</Button>}</div>
  </div></section>
}
