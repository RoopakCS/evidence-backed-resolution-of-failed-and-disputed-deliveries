import { useEffect, useRef, useState } from 'react'
import { Camera, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { createClientId } from '@/lib/client-id'
import type { CapturedPhoto } from '@/lib/attempt-draft'

export function CameraCapture({ onCapture, onClose }: { onCapture: (photo: CapturedPhoto) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let cancelled = false
    if (!navigator.mediaDevices?.getUserMedia) return
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      .then(media => {
        if (cancelled) { media.getTracks().forEach(track => track.stop()); return }
        stream.current = media
        if (video.current) {
          video.current.srcObject = media
          void video.current.play().catch(() => setError('Could not start the camera preview. Close and reopen the camera.'))
        }
      }).catch(() => setError('Camera access is unavailable. Allow camera permission in your browser settings, then reopen the camera.'))
    return () => { cancelled = true; stream.current?.getTracks().forEach(track => track.stop()) }
  }, [])

  async function capture() {
    if (!video.current || !ready || busy) return
    setBusy(true)
    const capturedAt = new Date().toISOString()
    const canvas = document.createElement('canvas')
    canvas.width = video.current.videoWidth
    canvas.height = video.current.videoHeight
    canvas.getContext('2d')?.drawImage(video.current, 0, 0)
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.9))
    if (!blob) { setError('Could not capture the photo. Please try again.'); setBusy(false); return }
    const location = await new Promise<{ latitude: number; longitude: number } | undefined>(resolve => {
      if (!navigator.geolocation) { resolve(undefined); return }
      navigator.geolocation.getCurrentPosition(
        position => resolve({ latitude: position.coords.latitude, longitude: position.coords.longitude }),
        () => resolve(undefined), { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
      )
    })
    const id = createClientId()
    onCapture({ id, file: new File([blob], `delivery-${id}.jpg`, { type: 'image/jpeg' }), capturedAt, ...location })
  }
  const unavailable = !navigator.mediaDevices?.getUserMedia
  return <section className="camera-screen" aria-label="Capture delivery photo">
    <Button className="camera-close" variant="secondary" size="icon" onClick={onClose} aria-label="Close camera"><X /></Button>
    <video ref={video} autoPlay playsInline muted onLoadedData={() => setReady(true)} onCanPlay={() => setReady(true)} aria-label="Live rear camera preview" />
    {(error || unavailable) && <p role="alert" className="camera-message">{error || 'Camera capture requires HTTPS and a browser with camera support.'}</p>}
    <div className="camera-controls"><p role="status">{busy ? 'Capturing photo and location…' : 'Keep the parcel and delivery spot in view.'}</p>
      <Button size="lg" disabled={!ready || busy || Boolean(error)} onClick={() => void capture()}><Camera /> Take photo</Button>
    </div>
  </section>
}

export function PhotoPreview({ photo }: { photo: CapturedPhoto }) {
  const image = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const objectUrl = URL.createObjectURL(photo.file)
    // Object URLs are released on replacement and unmount.
    if (image.current) image.current.src = objectUrl
    return () => URL.revokeObjectURL(objectUrl)
  }, [photo.file])
  return <img ref={image} alt="Captured delivery evidence" className="photo-preview" />
}
