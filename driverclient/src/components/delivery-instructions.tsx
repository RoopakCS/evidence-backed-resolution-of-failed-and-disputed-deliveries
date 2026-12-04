import { useId, useState } from 'react'
import { ExternalLink, Image, Mic, RefreshCw, Video } from 'lucide-react'
import type { DriverInstruction } from '@/api/driverApi'
import { Alert, AlertDescription, AlertTitle } from './ui/alert'
import { Button } from './ui/button'
import { Card, CardContent, CardHeader, CardTitle } from './ui/card'
import { safeInstructionUrl } from '@/lib/instruction-media'

function InstructionMedia({ kind, value, number }: { kind: 'photo' | 'audio' | 'video'; value: string; number: number }) {
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const labelId = useId()
  const url = safeInstructionUrl(value)
  const label = { photo: 'Photo', audio: 'Voice instruction', video: 'Video instruction' }[kind]
  const Icon = { photo: Image, audio: Mic, video: Video }[kind]
  return <figure className="instruction-media" data-kind={kind}>
    <figcaption id={labelId}><Icon aria-hidden="true" />{label}</figcaption>
    {!url || failed ? <Alert>
      <AlertTitle>{label} unavailable</AlertTitle>
      <AlertDescription>{url ? 'This media could not load. Check your connection and try again.' : 'The customer’s media link is unavailable.'}</AlertDescription>
      {url && <Button variant="outline" className="mt-docket-sm w-fit" onClick={() => { setFailed(false); setAttempt(current => current + 1) }}><RefreshCw data-icon="inline-start" />Try again</Button>}
    </Alert> : <>
      {kind === 'photo' ? <a className="instruction-photo-link" href={url} target="_blank" rel="noopener noreferrer" aria-label={`Open instruction ${number} photo at full size`}>
        <img key={attempt} src={url} alt={`Customer’s delivery reference for instruction ${number}`} loading="lazy" onError={() => setFailed(true)} />
        <span>View full photo<ExternalLink aria-hidden="true" /></span>
      </a> : kind === 'audio' ? <audio key={attempt} src={url} controls preload="none" aria-labelledby={labelId} onError={() => setFailed(true)} />
        : <video key={attempt} src={url} controls playsInline preload="none" aria-labelledby={labelId} onError={() => setFailed(true)} />}
    </>}
  </figure>
}

export function DeliveryInstructions({ instructions }: { instructions: DriverInstruction[] }) {
  if (!instructions.length) return <p className="muted">No special instructions</p>
  return <ol className="customer-instructions" aria-label="Customer delivery instructions">
    {instructions.map((item, index) => <li key={item.id}>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-docket-sm"><span className="number" aria-hidden="true">{index + 1}</span>{item.instructionType.replace(/([a-z])([A-Z])/g, '$1 $2')}</CardTitle>
        </CardHeader>
        <CardContent className="flex min-w-0 flex-col gap-docket-md">
          {item.instructionText?.trim() && <p className="instruction-copy" dir="auto">{item.instructionText}</p>}
          {(item.photoUrl || item.audioUrl || item.videoUrl) && <div className="instruction-media-grid">
            {item.photoUrl && <InstructionMedia key={`photo:${item.photoUrl}`} kind="photo" value={item.photoUrl} number={index + 1} />}
            {item.videoUrl && <InstructionMedia key={`video:${item.videoUrl}`} kind="video" value={item.videoUrl} number={index + 1} />}
            {item.audioUrl && <InstructionMedia key={`audio:${item.audioUrl}`} kind="audio" value={item.audioUrl} number={index + 1} />}
          </div>}
          {!item.instructionText?.trim() && !item.photoUrl && !item.audioUrl && !item.videoUrl && <p className="muted">No instruction content provided</p>}
        </CardContent>
      </Card>
    </li>)}
  </ol>
}
