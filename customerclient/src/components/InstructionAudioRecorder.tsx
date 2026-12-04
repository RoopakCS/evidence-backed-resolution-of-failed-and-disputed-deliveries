import { useEffect, useId, useRef, useState } from 'react';
import { Mic, Square, Trash2 } from 'lucide-react';
import { createClientId } from '../lib/client-id';
import { Alert } from './ui/alert';
import { Button } from './ui/button';
import { Field, FieldDescription, FieldLabel } from './ui/field';

export function InstructionAudioRecorder({ file, disabled, onChange, onBusyChange }: {
  file: File | null; disabled: boolean; onChange: (file: File | null) => void; onBusyChange: (busy: boolean) => void;
}) {
  const id = useId();
  const audio = useRef<HTMLAudioElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const generation = useRef(0);
  const [phase, setPhase] = useState<'idle' | 'requesting' | 'recording' | 'stopping'>('idle');
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');

  function release() {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
  }

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    if (audio.current) audio.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => () => {
    generation.current++;
    if (recorder.current) {
      recorder.current.onstop = null;
      recorder.current.ondataavailable = null;
      recorder.current.onerror = null;
      if (recorder.current.state !== 'inactive') recorder.current.stop();
    }
    release();
    onBusyChange(false);
  }, [onBusyChange]);

  function stop(discard = false) {
    if (discard) {
      generation.current++;
      if (recorder.current) recorder.current.onstop = null;
    }
    if (recorder.current?.state === 'recording') recorder.current.stop();
    release();
    setPhase(discard ? 'idle' : 'stopping');
    if (discard) onBusyChange(false);
  }

  async function start() {
    if (phase !== 'idle' || disabled || file) return;
    setError('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Voice recording needs HTTPS or localhost and a browser with microphone recording support.');
      return;
    }
    const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'].find(type => MediaRecorder.isTypeSupported(type));
    if (!mimeType) { setError('This browser cannot record a supported audio format. Please try another browser.'); return; }
    const current = ++generation.current;
    setPhase('requesting');
    setSeconds(0);
    onBusyChange(true);
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      if (current !== generation.current) { media.getTracks().forEach(track => track.stop()); return; }
      stream.current = media;
      const capture = new MediaRecorder(media, { mimeType });
      recorder.current = capture;
      const chunks: Blob[] = [];
      let size = 0;
      let failed = false;
      capture.ondataavailable = event => {
        if (current !== generation.current) return;
        if (event.data.size) { size += event.data.size; chunks.push(event.data); }
        if (size > 10 * 1024 * 1024 && capture.state === 'recording') {
          failed = true;
          setError('The recording is too large. Please record a shorter message.');
          stop();
        }
      };
      capture.onstop = () => {
        if (current !== generation.current) return;
        release();
        try {
          if (!failed) {
            const blob = new Blob(chunks, { type: capture.mimeType || mimeType });
            if (!blob.size) throw new Error('No audio was captured. Please try recording again.');
            const type = blob.type.split(';')[0];
            const extension = type === 'audio/mp4' ? 'm4a' : type === 'audio/ogg' ? 'ogg' : 'webm';
            onChange(new File([blob], `instruction-${createClientId()}.${extension}`, { type }));
          }
        } catch (reason) { setError(reason instanceof Error ? reason.message : 'The recording could not be saved. Please try again.'); }
        setPhase('idle');
        onBusyChange(false);
      };
      capture.onerror = () => {
        if (current !== generation.current) return;
        failed = true;
        setError('Microphone recording stopped unexpectedly. Please try again.');
        stop();
      };
      capture.start(1000);
      setPhase('recording');
      const started = Date.now();
      timer.current = setInterval(() => {
        const elapsed = Math.floor((Date.now() - started) / 1000);
        setSeconds(Math.min(elapsed, 120));
        if (elapsed >= 120 && capture.state === 'recording') stop();
      }, 250);
    } catch (reason) {
      if (current !== generation.current) return;
      release();
      setPhase('idle');
      onBusyChange(false);
      const name = reason instanceof DOMException ? reason.name : '';
      setError(name === 'NotAllowedError' ? 'Microphone permission was denied. Allow microphone access in your browser settings, then try again.'
        : name === 'NotFoundError' ? 'No microphone was found. Connect a microphone and try again.'
          : 'The microphone could not start. Close other apps using it and try again.');
    }
  }

  return <Field className="min-w-0 sm:col-span-2">
    <FieldLabel htmlFor={id}>Voice instruction (optional)</FieldLabel>
    {file ? <div className="flex min-w-0 flex-col gap-docket-sm rounded-xl border border-border p-docket-sm">
      <div className="flex items-center justify-between gap-docket-sm"><span className="text-sm">Voice instruction recorded</span><Button type="button" variant="ghost" size="icon" disabled={disabled} aria-label="Remove voice recording" onClick={() => { onChange(null); setError(''); }}><Trash2 /></Button></div>
      <audio id={id} ref={audio} controls preload="metadata" aria-label="Preview voice instruction" className="w-full min-w-0" />
    </div> : <div className="flex min-w-0 flex-wrap items-center gap-docket-sm">
      {phase === 'idle' ? <><Button id={id} type="button" variant="outline" size="icon" disabled={disabled} onClick={() => void start()} aria-label="Record voice instruction"><Mic /></Button><span className="text-sm text-muted-foreground">Record your delivery instructions</span></>
        : <><Button id={id} type="button" variant="destructive" aria-label="Stop recording" onClick={() => stop()} disabled={phase !== 'recording'}><Square data-icon="inline-start" />Stop recording</Button><span role="status" className="text-sm">{phase === 'requesting' ? 'Waiting for microphone permission…' : phase === 'stopping' ? 'Preparing recording…' : 'Recording'}</span>{phase === 'recording' && <time className="text-sm tabular-nums" aria-label="Recording duration">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</time>}<Button type="button" variant="ghost" onClick={() => stop(true)}>Cancel recording</Button></>}
    </div>}
    <FieldDescription>Speak in any language. Record up to 2 minutes, then listen before saving.</FieldDescription>
    {error && <Alert variant="destructive">{error}</Alert>}
  </Field>;
}
