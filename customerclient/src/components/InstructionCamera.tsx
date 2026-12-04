import { useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw } from 'lucide-react';
import { createClientId } from '../lib/client-id';
import { Alert } from './ui/alert';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';

export function InstructionCamera({ onCapture, onClose }: { onCapture: (file: File) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const active = useRef(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const supported = Boolean(navigator.mediaDevices?.getUserMedia);

  useEffect(() => {
    active.current = true;
    let cancelled = false;
    let stream: MediaStream | undefined;
    if (supported) {
      navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
        .then(async media => {
          if (cancelled) { media.getTracks().forEach(track => track.stop()); return; }
          stream = media;
          if (videoRef.current) {
            videoRef.current.srcObject = media;
            await videoRef.current.play();
          }
        }).catch(reason => {
          if (cancelled) return;
          setError(reason?.name === 'NotAllowedError'
            ? 'Camera permission was denied. Allow camera access in your browser settings, then try again.'
            : reason?.name === 'NotFoundError'
              ? 'No camera was found. Connect a camera, then try again.'
              : 'The camera could not start. Close other apps using it, then try again.');
        });
    }
    return () => { cancelled = true; active.current = false; stream?.getTracks().forEach(track => track.stop()); };
  }, [attempt, supported]);

  async function capture() {
    const video = videoRef.current;
    if (!video || !ready || busy) return;
    setBusy(true);
    try {
      if (!video.videoWidth || !video.videoHeight) throw new Error('Wait for the camera preview, then try again.');
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('This browser could not capture a photo. Please try another browser.');
      context.drawImage(video, 0, 0);
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.9));
      if (!blob) throw new Error('The photo could not be captured. Please try again.');
      if (active.current) onCapture(new File([blob], `dropoff-${createClientId()}.jpg`, { type: 'image/jpeg' }));
    } catch (reason) {
      if (active.current) setError(reason instanceof Error ? reason.message : 'Photo capture failed. Please try again.');
    } finally { if (active.current) setBusy(false); }
  }

  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="min-w-0 max-w-lg" closeLabel="Close camera">
      <DialogTitle className="pr-docket-xl font-heading text-lg font-medium">Photograph your drop-off spot</DialogTitle>
      <DialogDescription className="text-sm text-muted-foreground">Keep the entrance or preferred delivery spot in view.</DialogDescription>
      <video key={attempt} ref={videoRef} autoPlay playsInline muted aria-label="Live camera preview"
        className="aspect-[4/3] w-full min-w-0 rounded-lg bg-muted object-contain"
        onLoadedData={() => setReady(true)} />
      {!supported ? <Alert variant="destructive">Camera access requires HTTPS or localhost and a browser with camera support. Open this app over HTTPS to take a photo.</Alert>
        : error ? <Alert variant="destructive">{error}</Alert>
          : !ready && <p role="status" className="text-sm text-muted-foreground">Waiting for camera permission and preview…</p>}
      <div className="flex flex-wrap justify-end gap-docket-sm">
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        {error && supported ? <Button type="button" onClick={() => { setReady(false); setError(''); setAttempt(current => current + 1); }}><RefreshCw data-icon="inline-start" />Try again</Button>
          : <Button type="button" disabled={!supported || !ready || busy} onClick={() => void capture()}><Camera data-icon="inline-start" />{busy ? 'Capturing…' : 'Use photo'}</Button>}
      </div>
    </DialogContent>
  </Dialog>;
}
