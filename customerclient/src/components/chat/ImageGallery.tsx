import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Download, Images, LoaderCircle, Maximize2 } from 'lucide-react';
import { Attachment, AttachmentContent, AttachmentTitle, AttachmentDescription } from '../ui/attachment';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogTrigger } from '../ui/dialog';
import { Button } from '../ui/button';
import type { EvidenceAttachment } from '../../types/chat';
import { cn } from '../../lib/utils';
import { downloadEvidence } from '../../lib/downloadEvidence';

function GalleryImage({ image, className, alt }: { image: EvidenceAttachment; className: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  return failed
    ? <p role="status" className="p-docket-md text-sm text-muted-foreground">Image unavailable. Ask for the evidence again to refresh its link.</p>
    : <img src={image.url} alt={alt} className={className} referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
}

export function ImageGallery({ images, context, trigger, initialIndex = 0 }: { images: EvidenceAttachment[]; context?: string; trigger?: ReactNode; initialIndex?: number }) {
  const [selected, setSelected] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState(false);
  const downloadController = useRef<AbortController | null>(null);
  useEffect(() => () => downloadController.current?.abort(), []);
  const index = Math.min(selected, Math.max(0, images.length - 1));
  if (!images.length) return null;
  const choose = (next: number) => setSelected(Math.max(0, Math.min(images.length - 1, next)));
  return (
    <Dialog onOpenChange={(open) => {
      setDownloadError(false);
      if (open) choose(initialIndex);
      else downloadController.current?.abort();
    }}>
      {trigger ? <DialogTrigger asChild>{trigger}</DialogTrigger> : (
      <Attachment orientation="vertical" state="done" className="w-full max-w-xl border-0 focus-within:ring-0 gap-docket-sm has-data-[slot=attachment-content]:w-full">
        <AttachmentContent className="flex w-full items-center gap-docket-sm">
          <Images className="size-8 shrink-0 rounded-lg bg-secondary p-docket-xs text-primary" aria-hidden="true" />
          <div className="min-w-0">
            <AttachmentTitle>Delivery Evidence</AttachmentTitle>
            <AttachmentDescription>{images.length} {images.length === 1 ? 'image' : 'images'}{context ? ` · ${context}` : ''}</AttachmentDescription>
          </div>
        </AttachmentContent>
        <DialogTrigger asChild>
          <button type="button" aria-label={`Open gallery of ${images.length} delivery evidence images`} className="relative mx-docket-sm mb-docket-sm overflow-hidden rounded-xl bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-muted-foreground">
            <GalleryImage key={images[0].url} image={images[0]} alt="First delivery evidence image" className="h-64 w-full max-w-full object-contain sm:h-80" />
            <span className="absolute top-2 right-2 rounded-lg bg-card p-docket-sm text-primary"><Maximize2 className="size-4" aria-hidden="true" /></span>
          </button>
        </DialogTrigger>
      </Attachment>
      )}
      <DialogContent onKeyDown={(event) => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          choose(index + (event.key === 'ArrowLeft' ? -1 : 1));
        }
      }}>
        <div className="flex items-center gap-docket-sm pr-12">
          <Images className="size-8 rounded-lg bg-secondary p-docket-xs text-primary" aria-hidden="true" />
          <div className="min-w-0 flex-1"><DialogTitle className="font-heading font-semibold">Delivery Evidence</DialogTitle><p aria-live="polite" className="text-xs text-muted-foreground">{index + 1} of {images.length}</p></div>
          <Button type="button" variant="ghost" size="icon" disabled={downloading}
            aria-label={downloading ? 'Downloading image' : `Download image ${index + 1}`} title="Download image"
            onClick={async () => {
              const controller = new AbortController();
              downloadController.current = controller;
              setDownloading(true); setDownloadError(false);
              try { await downloadEvidence(images[index], controller.signal); }
              catch { if (!controller.signal.aborted) setDownloadError(true); }
              finally { setDownloading(false); }
            }}>
            {downloading ? <LoaderCircle className="animate-spin motion-reduce:animate-none" /> : <Download />}
          </Button>
        </div>
        {downloadError && <p role="alert" className="text-sm text-destructive">
          Download unavailable. The link may have expired or your browser may block direct downloads.{' '}
          <a href={images[index].url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="underline">Open the original image</a> to save it using your browser.
        </p>}
        <DialogDescription className="sr-only">Delivery evidence gallery. Use left and right arrow keys to navigate, and Escape to close.</DialogDescription>
        <div className="flex min-h-0 items-center justify-center gap-docket-xs">
          {images.length > 1 && <Button variant="subtle" size="icon" aria-label="Previous image" disabled={index === 0} onClick={() => choose(index - 1)}><ChevronLeft /></Button>}
          <div className="flex h-[55dvh] min-w-0 flex-1 items-center justify-center">
            <GalleryImage key={images[index].url} image={images[index]} alt={`Delivery evidence image ${index + 1} of ${images.length}`} className="max-h-full max-w-full object-contain" />
          </div>
          {images.length > 1 && <Button variant="subtle" size="icon" aria-label="Next image" disabled={index === images.length - 1} onClick={() => choose(index + 1)}><ChevronRight /></Button>}
        </div>
        {images.length > 1 && <div aria-label="Choose evidence image" className="flex max-w-full shrink-0 gap-docket-sm overflow-x-auto p-docket-xs">
          {images.map((image, n) => <button key={`${image.evidenceId}:${image.url}`} type="button" aria-label={`Show image ${n + 1}`} aria-pressed={n === index} onClick={() => choose(n)} className={cn('flex h-16 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-muted-foreground', n === index ? 'opacity-100' : 'opacity-60 hover:opacity-100')}>
            <GalleryImage key={image.url} image={image} alt={`Evidence thumbnail ${n + 1}`} className="h-full w-full max-w-full object-contain" />
          </button>)}
        </div>}
      </DialogContent>
    </Dialog>
  );
}
