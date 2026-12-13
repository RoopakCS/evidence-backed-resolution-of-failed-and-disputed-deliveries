import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, CalendarDays, Camera, Check, ChevronDown, CircleCheck, CircleX, Copy, FileText, Image, ImagePlus, MapPin, Package, Phone, Plus, RefreshCw, Share2, ShieldCheck, Signature, Trash2, Truck, UserRound, X, type LucideIcon } from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { getAttemptEvidence, getShipmentAttempts } from '../api/deliveryAttemptApi';
import { getAvailableEvidence } from '../lib/evidence';
import { ImageGallery } from '../components/chat/ImageGallery';
import { InstructionCamera } from '../components/InstructionCamera';
import { InstructionAudioRecorder } from '../components/InstructionAudioRecorder';
import { AuthApiError } from '../api/authApi';
import {
  createShipmentInstruction,
  getShipment,
  getShipmentInstructions,
  regenerateShareLink,
  revokeShareLink,
  uploadInstructionPhoto,
  uploadInstructionAudio,
} from '../api/shipmentApi';
import { Alert } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../components/ui/collapsible';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';
import { cn } from '../lib/utils';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '../components/ui/card';
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '../components/ui/field';
import { Input } from '../components/ui/input';
import { PortalHeader } from '../components/PortalHeader';
import { ShipmentDetailsLoading } from '../components/loading-states';
import { Textarea } from '../components/ui/textarea';
import type { LoginResponse } from '../types/auth';
import type { DeliveryAttempt, Evidence } from '../types/deliveryAttempt';
import {
  isShipmentEditable,
  type CreateInstructionRequest,
  type DeliveryInstruction,
  type InstructionType,
  type ShipmentDetails,
  type ShipmentStatus,
} from '../types/shipment';

interface ShipmentDetailsPageProps {
  session: LoginResponse;
  onSignOut: () => Promise<void>;
}

type DetailSection = 'attempts' | 'instructions';
type ActionName = 'instruction';
type AttemptWithEvidence = DeliveryAttempt & { evidenceLoadError?: string };

interface InstructionDraft {
  instructionType: InstructionType;
  dropOffPlace: string;
  gateOrAccessCode: string;
  floor: string;
  door: string;
  instructionText: string;
  photoUrl: string;
}

const instructionTypes: InstructionType[] = [
  'DeliveryLocation',
  'ContactPreference',
  'DeliveryTime',
  'SpecialHandling',
  'Other',
];

function emptyInstructionDraft(): InstructionDraft {
  return {
    instructionType: 'DeliveryLocation',
    dropOffPlace: '',
    gateOrAccessCode: '',
    floor: '',
    door: '',
    instructionText: '',
    photoUrl: '',
  };
}

function apiErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function formatStatus(status: string): string {
  return status.replace(/([a-z])([A-Z])/g, '$1 $2');
}

function formatDateTime(value: string | null): string {
  if (!value) return 'Not available';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function getSafeExternalUrl(value: string | null): string | null {
  if (!value) return null;

  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

function statusBadgeVariant(
  status: ShipmentStatus,
): 'default' | 'success' | 'muted' | 'outline' {
  if (status === 'Delivered' || status === 'Returned') return 'success';
  if (status === 'InTransit' || status === 'OutForDelivery') return 'default';
  if (status === 'DeliveryFailed' || status === 'Rescheduled' || status === 'ReturnInitiated') {
    return 'outline';
  }
  return 'muted';
}

async function getAttemptsWithEvidence(shipmentId: string): Promise<AttemptWithEvidence[]> {
  const attempts = await getShipmentAttempts(shipmentId);

  return Promise.all(
    attempts.map(async (attempt) => {
      if (attempt.evidence.length === 0) return attempt;

      try {
        const evidence = await getAvailableEvidence(await getAttemptEvidence(attempt.attemptId));
        return { ...attempt, evidence };
      } catch (error) {
        return {
          ...attempt,
          evidence: [],
          evidenceLoadError: apiErrorMessage(error, 'Evidence links could not be loaded.'),
        };
      }
    }),
  );
}

function SectionError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Alert variant="destructive" className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <span>{message}</span>
      <Button type="button" variant="outline" onClick={onRetry}>
        Retry
      </Button>
    </Alert>
  );
}

function ShipmentSection({ title, icon: Icon, children, action, keepOpen = false }: {
  title: string;
  icon: LucideIcon;
  children: ReactNode;
  action?: ReactNode;
  keepOpen?: boolean;
}) {
  const [open, setOpen] = useState(true);
  return (
    <Collapsible open={open || keepOpen} onOpenChange={next => { if (!keepOpen) setOpen(next); }} asChild>
      <Card className="min-w-0 overflow-hidden">
        <CardHeader spacing="none" className="border-b border-border">
          <div className="flex min-w-0 items-center justify-between gap-docket-sm pr-docket-md">
            <CardTitle className="hidden items-center gap-docket-sm px-docket-lg py-docket-md md:flex">
              <Icon className="size-5 shrink-0 text-primary" strokeWidth={1.5} aria-hidden="true" />
              {title}
            </CardTitle>
            <h2 className="min-w-0 flex-1 md:hidden">
              <CollapsibleTrigger asChild>
                <Button variant="ghost" className="group h-auto min-h-12 w-full justify-start gap-docket-sm rounded-none px-docket-md py-3">
                  <Icon data-icon="inline-start" aria-hidden="true" />
                  <span>{title}</span>
                  <ChevronDown data-icon="inline-end" className="ml-auto shrink-0 transition-transform group-data-[state=closed]:-rotate-90 motion-reduce:transition-none" aria-hidden="true" />
                </Button>
              </CollapsibleTrigger>
            </h2>
            {action && <div className="shrink-0" onClickCapture={() => setOpen(true)}>{action}</div>}
          </div>
        </CardHeader>
        {/* Keep one mounted content tree so collapsing never discards instruction drafts.
            Desktop always shows content, including after a closed mobile section is resized. */}
        <CollapsibleContent forceMount className="data-[state=closed]:hidden md:data-[state=closed]:block">
          <CardContent className="p-docket-md md:px-docket-lg md:py-docket-md">{children}</CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}

function ShipmentDate({ label, value, icon: Icon }: { label: string; value: string | null; icon: LucideIcon }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-primary">
        <Icon className="size-5" strokeWidth={1.5} aria-hidden="true" />
      </span>
      <div className="min-w-0 text-sm">
        <dt className="text-muted-foreground">{label}</dt>
        <dd className="tabular-nums">
          {value ? <time dateTime={value}>{formatDateTime(value)}</time> : 'Not recorded'}
        </dd>
      </div>
    </div>
  );
}

function EvidenceList({ evidence, error }: { evidence: Evidence[]; error?: string }) {
  if (evidence.length === 0 && !error) {
    return <p className="text-xs text-muted-foreground">No verified images available</p>;
  }

  const images = evidence.map(image => ({
    evidenceId: image.evidenceId, attemptId: image.attemptId,
    mediaType: image.mediaType, url: image.downloadUrl!,
  }));
  const types = [...new Set(evidence.map(item => item.evidenceType))];

  return (
    <div className="flex flex-wrap items-center gap-docket-sm">
      {error && <p className="w-full text-sm text-destructive" role="alert">{error}</p>}
      {types.map(type => {
        const count = evidence.filter(item => item.evidenceType === type).length;
        const Icon = type === 'Signature' ? Signature : Image;
        const label = type === 'DeliveryPhoto' ? (count > 1 ? 'Photos' : 'Photo') : formatStatus(type);
        return <ImageGallery
          key={type}
          images={images}
          initialIndex={evidence.findIndex(item => item.evidenceType === type)}
          trigger={<Button type="button" variant="outline" size="sm" aria-label={'View ' + label.toLowerCase() + ' evidence'}>
            <Icon data-icon="inline-start" aria-hidden="true" />
            {label}{count > 1 && ' (' + count + ')'}
          </Button>}
        />;
      })}
    </div>
  );
}

export function ShipmentDetailsPage({ session, onSignOut }: ShipmentDetailsPageProps) {
  const { shipmentId } = useParams();
  const [shipment, setShipment] = useState<ShipmentDetails | null>(null);
  const [attempts, setAttempts] = useState<AttemptWithEvidence[]>([]);
  const [instructions, setInstructions] = useState<DeliveryInstruction[]>([]);
  const [sectionErrors, setSectionErrors] = useState<Partial<Record<DetailSection, string>>>({});
  const [pageError, setPageError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [savingAction, setSavingAction] = useState<ActionName | null>(null);
  const [searchParams] = useSearchParams();
  const justCreated = searchParams.get('created') === '1';
  const justClaimed = searchParams.get('claimed') === '1';
  const [actionSuccess, setActionSuccess] = useState<string | null>(
    justClaimed
      ? 'You are now confirmed as the receiver for this shipment. You can add delivery instructions, view delivery attempts, or ask the AI assistant about it.'
      : justCreated
        ? 'Shipment created! Copy the share link below and send it to your receiver.'
        : null,
  );
  const [shareCopyState, setShareCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [shareBusy, setShareBusy] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);

  const [instructionFormOpen, setInstructionFormOpen] = useState(false);
  const [instructionDraft, setInstructionDraft] = useState<InstructionDraft>(emptyInstructionDraft);
  const [instructionError, setInstructionError] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioBusy, setAudioBusy] = useState(false);
  const uploadedAudio = useRef<{ file: File; url: string } | null>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const instructionErrorRef = useRef<HTMLDivElement | null>(null);
  const instructionSubmitPending = useRef(false);

  useEffect(() => {
    if (instructionError) instructionErrorRef.current?.focus();
  }, [instructionError]);

  useEffect(() => {
    let active = true;

    async function loadDetails() {
      setIsLoading(true);
      setPageError(null);
      setCopyState('idle');
      setSectionErrors({});
      setShipment(null);
      setAttempts([]);
      setInstructions([]);

      if (!shipmentId) {
        setPageError('Shipment ID is missing.');
        setIsLoading(false);
        return;
      }

      try {
        const [shipmentResult, attemptsResult, instructionsResult] = await Promise.allSettled([
          getShipment(shipmentId),
          getAttemptsWithEvidence(shipmentId),
          getShipmentInstructions(shipmentId),
        ]);
        if (!active) return;

        if (shipmentResult.status === 'rejected') {
          setPageError(apiErrorMessage(shipmentResult.reason, 'Shipment details could not be loaded.'));
          return;
        }
        setShipment(shipmentResult.value);

        const nextErrors: Partial<Record<DetailSection, string>> = {};
        if (attemptsResult.status === 'fulfilled') setAttempts(attemptsResult.value);
        else nextErrors.attempts = apiErrorMessage(attemptsResult.reason, 'Delivery attempts could not be loaded.');

        if (instructionsResult.status === 'fulfilled') setInstructions(instructionsResult.value);
        else nextErrors.instructions = apiErrorMessage(instructionsResult.reason, 'Delivery instructions could not be loaded.');

        setSectionErrors(nextErrors);
      } catch (error) {
        if (active) {
          setPageError(apiErrorMessage(error, 'Shipment details could not be loaded.'));
        }
      } finally {
        if (active) setIsLoading(false);
      }
    }

    void loadDetails();
    return () => {
      active = false;
    };
  }, [shipmentId, reloadKey]);

  const retryLoad = () => setReloadKey((current) => current + 1);

  const uploadPhoto = async (file: File) => {
    if (!shipmentId) { setInstructionError('Shipment ID is missing. Reopen this shipment before uploading a photo.'); return; }
    setInstructionError(null);
    setUploadingPhoto(true);
    try {
      const uploadedUrl = await uploadInstructionPhoto(shipmentId, file);
      setInstructionDraft((current) => ({ ...current, photoUrl: uploadedUrl }));
    } catch (error) {
      setInstructionError(
        error instanceof AuthApiError
          ? error.message
          : error instanceof Error
            ? error.message
            : 'Drop-off photo could not be uploaded.',
      );
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handlePhotoSelected = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void uploadPhoto(file);
  };

  const handleInstructionSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (instructionSubmitPending.current || audioBusy || uploadingPhoto) return;
    if (!shipmentId) { setInstructionError('Shipment ID is missing. Reopen this shipment before saving.'); return; }

    const trimmedDropOff = instructionDraft.dropOffPlace.trim();
    const trimmedText = instructionDraft.instructionText.trim();
    const trimmedPhotoUrl = instructionDraft.photoUrl.trim();
    if (!trimmedDropOff && !trimmedText && !trimmedPhotoUrl && !audioFile) {
      setInstructionError('Add delivery instructions, a drop-off place, a photo, or a voice recording before saving.');
      return;
    }

    setInstructionError(null);
    setActionSuccess(null);
    setSavingAction('instruction');
    instructionSubmitPending.current = true;
    const payload: CreateInstructionRequest = {
      instructionType: instructionDraft.instructionType,
      dropOffPlace: trimmedDropOff || undefined,
      gateOrAccessCode: instructionDraft.gateOrAccessCode,
      floor: instructionDraft.floor,
      door: instructionDraft.door,
      instructionText: trimmedText,
      photoUrl: trimmedPhotoUrl || undefined,
    };

    try {
      if (audioFile) {
        if (uploadedAudio.current?.file !== audioFile) {
          const url = await uploadInstructionAudio(shipmentId, audioFile);
          uploadedAudio.current = { file: audioFile, url };
        }
        payload.audioUrl = uploadedAudio.current.url;
      }
      const saved = await createShipmentInstruction(shipmentId, payload);
      setInstructions((current) => [saved, ...current]);
      setInstructionFormOpen(false);
      setInstructionDraft(emptyInstructionDraft());
      setAudioFile(null);
      uploadedAudio.current = null;
      setActionSuccess('Delivery instruction added.');
    } catch (error) {
      setInstructionError(apiErrorMessage(error, 'Delivery instruction could not be saved.'));
    } finally {
      instructionSubmitPending.current = false;
      setSavingAction(null);
    }
  };

  const cancelInstructionForm = () => {
    setInstructionFormOpen(false);
    setInstructionDraft(emptyInstructionDraft());
    setInstructionError(null);
    setAudioFile(null);
    uploadedAudio.current = null;
  };

  const openInstructionForm = () => {
    setInstructionDraft(emptyInstructionDraft());
    setInstructionFormOpen(true);
    setInstructionError(null);
    setAudioFile(null);
    uploadedAudio.current = null;
  };

  const canAddInstructions = shipment ? isShipmentEditable(shipment.status) : false;

  const deliveredAttempt = attempts
    .filter(attempt => attempt.result === 'Delivered')
    .sort((a, b) => Date.parse(b.capturedAt) - Date.parse(a.capturedAt))[0];

  const copyTrackingNumber = async () => {
    if (!shipment) return;
    try {
      await navigator.clipboard.writeText(shipment.trackingNumber);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  };

  const shareUrl = shipment?.shareToken
    ? `${window.location.origin}/share/${encodeURIComponent(shipment.shareToken)}`
    : '';

  const copyShareUrl = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareCopyState('copied');
      setTimeout(() => setShareCopyState('idle'), 2500);
    } catch {
      setShareCopyState('failed');
    }
  };

  const handleRegenerateShareLink = async () => {
    if (!shipment || shareBusy) return;
    setShareBusy(true);
    setShareError(null);
    setShareCopyState('idle');
    try {
      const updated = await regenerateShareLink(shipment.id);
      setShipment((current) =>
        current ? { ...current, shareToken: updated.shareToken, isReceiverClaimed: updated.isReceiverClaimed } : current,
      );
      setActionSuccess('Share link regenerated. Any previous link is no longer valid.');
    } catch (error) {
      setShareError(apiErrorMessage(error, 'Unable to regenerate share link.'));
    } finally {
      setShareBusy(false);
    }
  };

  const handleRevokeShareLink = async () => {
    if (!shipment || shareBusy) return;
    setShareBusy(true);
    setShareError(null);
    setShareCopyState('idle');
    try {
      const updated = await revokeShareLink(shipment.id);
      setShipment((current) =>
        current ? { ...current, shareToken: updated.shareToken, isReceiverClaimed: updated.isReceiverClaimed } : current,
      );
      setActionSuccess('Share link revoked.');
    } catch (error) {
      setShareError(apiErrorMessage(error, 'Unable to revoke share link.'));
    } finally {
      setShareBusy(false);
    }
  };

  const renderInstructionForm = () => (
    <form onSubmit={handleInstructionSubmit} aria-busy={savingAction === 'instruction'} className="mt-docket-lg w-full min-w-0 rounded-xl border border-border p-docket-sm sm:p-docket-md">
      <FieldSet className="w-full min-w-0" disabled={savingAction === 'instruction'}>
        <FieldLegend>New delivery instruction</FieldLegend>
        <FieldGroup className="grid min-w-0 grid-cols-1 gap-docket-md sm:grid-cols-2 [&>[data-slot=field]]:min-w-0">
          <Field>
            <FieldLabel htmlFor="instruction-type">Instruction type</FieldLabel>
            <Select
              value={instructionDraft.instructionType}
              onValueChange={(value) =>
                setInstructionDraft((current) => ({
                  ...current,
                  instructionType: value as InstructionType,
                }))
              }
            >
              <SelectTrigger id="instruction-type" className="w-full min-w-0">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectGroup>
                  {instructionTypes.map((type) => (
                    <SelectItem key={type} value={type}>{formatStatus(type)}</SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="instruction-drop-off">Drop-off place (optional)</FieldLabel>
            <Input
              id="instruction-drop-off"
              value={instructionDraft.dropOffPlace}
              onChange={(event) =>
                setInstructionDraft((current) => ({ ...current, dropOffPlace: event.target.value }))
              }
              maxLength={100}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="instruction-access-code">Gate or access code</FieldLabel>
            <Input
              id="instruction-access-code"
              value={instructionDraft.gateOrAccessCode}
              onChange={(event) =>
                setInstructionDraft((current) => ({ ...current, gateOrAccessCode: event.target.value }))
              }
              maxLength={50}
            />
          </Field>
          <div className="grid min-w-0 grid-cols-2 gap-docket-sm [&>[data-slot=field]]:min-w-0">
            <Field>
              <FieldLabel htmlFor="instruction-floor">Floor</FieldLabel>
              <Input
                id="instruction-floor"
                value={instructionDraft.floor}
                onChange={(event) =>
                  setInstructionDraft((current) => ({ ...current, floor: event.target.value }))
                }
                maxLength={30}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="instruction-door">Door</FieldLabel>
              <Input
                id="instruction-door"
                value={instructionDraft.door}
                onChange={(event) =>
                  setInstructionDraft((current) => ({ ...current, door: event.target.value }))
                }
                maxLength={30}
              />
            </Field>
          </div>
          <Field className="sm:col-span-2">
            <FieldLabel htmlFor="instruction-text">Additional instructions</FieldLabel>
            <Textarea
              id="instruction-text"
              value={instructionDraft.instructionText}
              onChange={(event) =>
                setInstructionDraft((current) => ({ ...current, instructionText: event.target.value }))
              }
              maxLength={500}
              rows={3}
            />
          </Field>
          <InstructionAudioRecorder file={audioFile} disabled={uploadingPhoto || savingAction !== null}
            onChange={file => { setAudioFile(file); uploadedAudio.current = null; }} onBusyChange={setAudioBusy} />
          <Field className="sm:col-span-2">
            <FieldLabel htmlFor="instruction-photo-gallery">Drop-off spot photo (optional)</FieldLabel>
            <input
              ref={galleryInputRef}
              id="instruction-photo-gallery"
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={handlePhotoSelected}
              disabled={uploadingPhoto || savingAction !== null}
            />
            <div className="flex min-w-0 flex-wrap items-center gap-docket-sm [&>button]:max-w-full [&>button]:whitespace-normal">
              <Button
                type="button"
                variant="outline"
                onClick={() => galleryInputRef.current?.click()}
                disabled={uploadingPhoto || savingAction !== null}
              >
                <ImagePlus data-icon="inline-start" aria-hidden="true" />
                {uploadingPhoto ? 'Uploading photo…' : 'Choose from gallery'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCameraOpen(true)}
                disabled={uploadingPhoto || savingAction !== null}
              >
                <Camera data-icon="inline-start" aria-hidden="true" />
                Take photo
              </Button>
            </div>
            <FieldDescription>
              Add a photo of your preferred drop-off spot from your gallery or camera.
            </FieldDescription>
            {getSafeExternalUrl(instructionDraft.photoUrl) && (
              <div className="mt-docket-sm flex w-full min-w-0 flex-wrap items-center gap-docket-sm rounded-xl border border-border p-docket-sm">
                <img
                  src={getSafeExternalUrl(instructionDraft.photoUrl) ?? undefined}
                  alt="Selected drop-off spot"
                  className="size-12 shrink-0 rounded-lg border border-border object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium wrap-anywhere">Drop-off spot photo attached</p>
                  <p className="truncate text-xs text-muted-foreground">{instructionDraft.photoUrl}</p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setInstructionDraft((current) => ({ ...current, photoUrl: '' }))}
                  disabled={uploadingPhoto || savingAction !== null}
                  aria-label="Remove photo"
                >
                  <X aria-hidden="true" />
                </Button>
              </div>
            )}
          </Field>
        </FieldGroup>
      </FieldSet>
      {instructionError && <Alert ref={instructionErrorRef} tabIndex={-1} variant="destructive" className="mt-docket-md wrap-anywhere">{instructionError}</Alert>}
      <div className="mt-docket-lg flex min-w-0 flex-col-reverse justify-end gap-docket-sm sm:flex-row [&>button]:w-full sm:[&>button]:w-auto">
        <Button
          type="button"
          variant="outline"
          onClick={cancelInstructionForm}
          disabled={audioBusy || uploadingPhoto || savingAction !== null}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={audioBusy || uploadingPhoto || savingAction !== null}>
          {savingAction === 'instruction' ? 'Saving…' : 'Add instruction'}
        </Button>
      </div>
    </form>
  );

  return (
    <div className="min-h-svh bg-page-background portal-shell">
      <a href="#main-content" className="sr-only z-50 rounded-xl bg-background px-docket-md py-3 focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:ring-2 focus:ring-ring">
        Skip to content
      </a>
      <PortalHeader session={session} activePage="shipments" onSignOut={onSignOut} />
      {cameraOpen && <InstructionCamera onClose={() => setCameraOpen(false)} onCapture={file => { setCameraOpen(false); void uploadPhoto(file); }} />}

      <main id="main-content" className="mx-auto w-full min-w-0 max-w-6xl px-docket-md pb-docket-lg pt-docket-xs md:px-docket-lg lg:px-docket-xl lg:py-docket-lg">
        <Button asChild variant="ghost" className="mb-docket-md px-0">
          <Link to="/shipments"><ArrowLeft data-icon="inline-start" aria-hidden="true" />My shipments</Link>
        </Button>

        {isLoading ? (
          <ShipmentDetailsLoading />
        ) : pageError ? (
          <SectionError message={pageError} onRetry={retryLoad} />
        ) : shipment ? (
          <div className="flex min-w-0 flex-col gap-docket-md md:gap-5">
            {actionSuccess && <Alert variant="success" role="status">{actionSuccess}</Alert>}
            <header className="flex min-w-0 flex-col gap-docket-sm md:flex-row md:items-start md:justify-between">
              <div className="min-w-0">
                <div className="flex min-w-0 items-center gap-docket-xs md:gap-docket-sm">
                  <h1 className="min-w-0 break-all font-display text-xl font-semibold leading-tight tabular-nums sm:text-2xl lg:text-3xl">
                    {shipment.trackingNumber}
                  </h1>
                  <Button type="button" variant="ghost" size="icon" aria-label={copyState === 'copied' ? 'Tracking number copied' : 'Copy tracking number'} title="Copy tracking number" onClick={() => void copyTrackingNumber()}>
                    {copyState === 'copied' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                  </Button>
                </div>
                <p className="mt-docket-xs hidden text-sm text-muted-foreground md:block">Delivery information and activity for this shipment</p>
                <span className="sr-only" role="status">{copyState === 'copied' ? 'Tracking number copied' : ''}</span>
                {copyState === 'failed' && <p className="mt-docket-xs text-sm text-destructive" role="alert">Could not copy. Select the tracking number to copy it.</p>}
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2 md:mt-docket-sm">
                {shipment.callerRole && (shipment.callerRole === 'Sender' || shipment.callerRole === 'Receiver') && (
                  <Badge variant={shipment.callerRole === 'Receiver' ? 'default' : 'muted'}>
                    {shipment.callerRole}
                  </Badge>
                )}
                <Badge variant={statusBadgeVariant(shipment.status)}>
                  {shipment.status === 'Delivered' && <Check className="size-4" aria-hidden="true" />}
                  {formatStatus(shipment.status)}
                </Badge>
              </div>
            </header>

            <Card>
              <CardContent className="p-docket-md md:px-docket-lg">
                <dl className="grid gap-3 md:grid-cols-3 md:gap-docket-lg">
                  <ShipmentDate label="Created" value={shipment.createdAt} icon={CalendarDays} />
                  <ShipmentDate label="Expected" value={shipment.expectedDeliveryDate} icon={Truck} />
                  <ShipmentDate
                    label={shipment.status === 'Delivered' ? 'Delivered' : 'Updated'}
                    value={shipment.status === 'Delivered' ? deliveredAttempt?.capturedAt ?? null : shipment.updatedAt}
                    icon={shipment.status === 'Delivered' ? CircleCheck : FileText}
                  />
                </dl>
              </CardContent>
            </Card>

            {shipment.callerRole === 'Sender' && (
              <ShipmentSection
                title="Share with receiver"
                icon={Share2}
                keepOpen={justCreated}
                action={
                  shipment.isReceiverClaimed ? (
                    <Badge variant="success">Receiver confirmed</Badge>
                  ) : (
                    <Badge variant="muted">Waiting for receiver</Badge>
                  )
                }
              >
                <div className="flex flex-col gap-docket-md">
                  <p className="text-sm text-muted-foreground">
                    {shipment.isReceiverClaimed
                      ? `Confirmed by receiver${shipment.receiverClaimedAt ? ` on ${formatDateTime(shipment.receiverClaimedAt)}` : ''}. The receiver can add delivery instructions, view attempts, open tickets, and chat with the AI assistant.`
                      : 'Send this link to the receiver so they can register or sign in, confirm receipt access, add delivery instructions, and ask the AI assistant about this shipment.'}
                  </p>
                  {shareError && (
                    <Alert variant="destructive" role="alert">
                      {shareError}
                    </Alert>
                  )}
                  {shipment.shareToken ? (
                    <div className="flex flex-col gap-docket-sm sm:flex-row sm:items-center">
                      <Input
                        readOnly
                        aria-label="Shareable receiver link"
                        value={shareUrl}
                        className="font-mono text-xs sm:flex-1"
                        onFocus={(event) => event.currentTarget.select()}
                      />
                      <div className="flex flex-wrap gap-2">
                        <Button type="button" onClick={() => void copyShareUrl()} disabled={shareBusy}>
                          {shareCopyState === 'copied' ? (
                            <>
                              <Check data-icon="inline-start" aria-hidden="true" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy data-icon="inline-start" aria-hidden="true" />
                              Copy link
                            </>
                          )}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => void handleRegenerateShareLink()}
                          disabled={shareBusy}
                        >
                          <RefreshCw data-icon="inline-start" aria-hidden="true" />
                          Regenerate
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => void handleRevokeShareLink()}
                          disabled={shareBusy}
                        >
                          <Trash2 data-icon="inline-start" aria-hidden="true" />
                          Revoke
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-docket-sm">
                      <p className="text-sm text-muted-foreground">
                        The share link has been revoked. Generate a new link if you still need to invite a receiver.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => void handleRegenerateShareLink()}
                        disabled={shareBusy}
                      >
                        <RefreshCw data-icon="inline-start" aria-hidden="true" />
                        Generate link
                      </Button>
                    </div>
                  )}
                  {shareCopyState === 'failed' && (
                    <p className="text-sm text-destructive" role="alert">
                      Could not copy automatically. Select the link above and copy it manually.
                    </p>
                  )}
                </div>
              </ShipmentSection>
            )}

            <ShipmentSection title="Delivery summary" icon={Package}>
              <div className="grid gap-3 text-sm md:grid-cols-2 md:gap-x-docket-lg md:gap-y-docket-md">
                <div className="order-1 flex min-w-0 items-start gap-3">
                  <UserRound className="mt-docket-xs size-5 shrink-0 text-primary" strokeWidth={1.5} aria-hidden="true" />
                  <div className="flex min-w-0 flex-wrap items-baseline gap-x-docket-sm md:block">
                    <p className="hidden text-muted-foreground md:block">Recipient</p>
                    <p className="font-medium wrap-anywhere">{shipment.recipientName}</p>
                    <span className="text-muted-foreground md:hidden" aria-hidden="true">·</span>
                    <p className="text-muted-foreground wrap-anywhere">{shipment.recipientPhone}</p>
                  </div>
                </div>
                <div className="order-2 flex min-w-0 items-start gap-3 md:order-3 md:col-start-2 md:row-span-2 md:row-start-1 md:border-l md:border-border md:pl-docket-lg">
                  <MapPin className="mt-docket-xs size-5 shrink-0 text-primary" strokeWidth={1.5} aria-hidden="true" />
                  <div className="min-w-0 wrap-anywhere">
                    <p className="hidden text-muted-foreground md:block">Delivery address</p>
                    <p className="font-medium">{shipment.addressLine1}</p>
                    <div className="text-muted-foreground">
                      {shipment.addressLine2 && <p className="inline md:block">{shipment.addressLine2}<span className="md:hidden">, </span></p>}
                      <p className="inline md:block">{[shipment.city, shipment.state, shipment.postalCode].filter(Boolean).join(', ')}</p>
                      <p className="block">{shipment.country}</p>
                    </div>
                  </div>
                </div>
                <div className="order-3 flex min-w-0 items-start gap-3 md:order-2">
                  <ShieldCheck className="mt-docket-xs size-5 shrink-0 text-primary" strokeWidth={1.5} aria-hidden="true" />
                  <div>
                    <p className="hidden text-muted-foreground md:block">Requirements</p>
                    <p><span className="font-medium">Signature:</span> {shipment.requireRecipientSignature ? 'Required' : 'Not required'}</p>
                    <p>ID verification: {shipment.requireRecipientIdVerification ? 'Required' : 'Not required'}</p>
                    <p>Alternate recipient: {shipment.allowAlternateRecipient && !shipment.requireRecipientIdVerification ? 'Permitted' : 'Not permitted'}</p>
                  </div>
                </div>
              </div>
            </ShipmentSection>

            <ShipmentSection title="Delivery attempts" icon={Truck}>
              {sectionErrors.attempts ? (
                <SectionError message={sectionErrors.attempts} onRetry={retryLoad} />
              ) : attempts.length === 0 ? (
                <p className="text-sm text-muted-foreground">No delivery attempts have been recorded yet</p>
              ) : (
                <div className="flex flex-col gap-3">
                  {attempts.map(attempt => (
                    <article key={attempt.attemptId} className="min-w-0 md:rounded-xl md:border md:border-border md:p-docket-md">
                      <div className="flex min-w-0 flex-col gap-docket-sm md:flex-row md:items-center md:justify-between md:gap-docket-md">
                        <div className="flex min-w-0 items-start gap-3">
                          <span className={cn('mt-docket-xs shrink-0', attempt.result === 'Delivered' ? 'text-success-foreground' : 'text-destructive')}>
                            {attempt.result === 'Delivered' ? <CircleCheck className="size-6" strokeWidth={1.5} aria-hidden="true" /> : <CircleX className="size-6" strokeWidth={1.5} aria-hidden="true" />}
                          </span>
                          <div className="min-w-0">
                            <h3 className="text-sm font-medium">{attempt.result === 'Delivered' ? 'Delivery completed' : 'Delivery failed'}</h3>
                            <time className="text-xs tabular-nums text-muted-foreground md:text-sm" dateTime={attempt.capturedAt}>{formatDateTime(attempt.capturedAt)}</time>
                          </div>
                        </div>
                        <div className="pl-9 md:shrink-0 md:pl-0">
                          <EvidenceList evidence={attempt.evidence} error={attempt.evidenceLoadError} />
                        </div>
                      </div>
                      {attempt.failureReason && <p className="mt-docket-sm pl-9 text-sm"><span className="font-medium">Reason:</span> {formatStatus(attempt.failureReason)}</p>}
                      {attempt.attemptNote && <p className="mt-docket-sm whitespace-pre-wrap pl-9 text-sm wrap-anywhere">{attempt.attemptNote}</p>}
                    </article>
                  ))}
                </div>
              )}
            </ShipmentSection>

            <ShipmentSection title="Delivery instructions" icon={FileText} keepOpen={audioBusy} action={canAddInstructions && instructions.length > 0 && !instructionFormOpen && (
              <Button type="button" variant="outline" size="icon" className="sm:h-9 sm:w-auto sm:px-3" aria-label="Add instruction" onClick={openInstructionForm} disabled={savingAction !== null || Boolean(sectionErrors.instructions)}>
                <Plus data-icon="inline-start" aria-hidden="true" /><span className="hidden sm:inline">Add instruction</span>
              </Button>
            )}>
              {sectionErrors.instructions ? (
                <SectionError message={sectionErrors.instructions} onRetry={retryLoad} />
              ) : instructions.length === 0 ? (
                <div className="flex min-w-0 flex-col items-start gap-docket-md">
                  <p className="text-sm text-muted-foreground">No delivery instructions have been added</p>
                  {canAddInstructions && !instructionFormOpen && <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={openInstructionForm} disabled={savingAction !== null}>
                    <Plus data-icon="inline-start" aria-hidden="true" />Add instruction
                  </Button>}
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {instructions.map(instruction => {
                    const Icon = instruction.type === 'ContactPreference' ? Phone : instruction.type === 'DeliveryLocation' ? MapPin : FileText;
                    return (
                      <article key={instruction.id} className="flex min-w-0 items-start gap-3 text-sm md:rounded-xl md:border md:border-border md:p-docket-md">
                        <Icon className="mt-docket-xs size-5 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-docket-sm">
                            <h3 className="font-medium">{formatStatus(instruction.type)}</h3>
                            <Badge variant={instruction.status === 'Completed' || instruction.status === 'Followed' ? 'success' : 'muted'}>{formatStatus(instruction.status)}</Badge>
                          </div>
                          {instruction.dropOffPlace && <p className="mt-docket-sm wrap-anywhere">{instruction.dropOffPlace}</p>}
                          {(instruction.gateOrAccessCode || instruction.floor || instruction.door) && <p className="mt-docket-sm text-muted-foreground wrap-anywhere">
                            {[
                              instruction.gateOrAccessCode && 'Access code: ' + instruction.gateOrAccessCode,
                              instruction.floor && 'Floor: ' + instruction.floor,
                              instruction.door && 'Door: ' + instruction.door,
                            ].filter(Boolean).join(' · ')}
                          </p>}
                          {instruction.text && <p className="mt-docket-sm whitespace-pre-wrap wrap-anywhere" dir="auto">{instruction.text}</p>}
                          {getSafeExternalUrl(instruction.audioUrl ?? null) && <audio controls preload="none" src={getSafeExternalUrl(instruction.audioUrl ?? null) ?? undefined} aria-label="Customer voice instruction" className="mt-docket-sm w-full min-w-0" />}
                          {getSafeExternalUrl(instruction.photoUrl) && <a
                            className="mt-docket-sm inline-block text-primary underline underline-offset-2"
                            href={getSafeExternalUrl(instruction.photoUrl) ?? undefined} target="_blank" rel="noopener noreferrer"
                          >Open instruction photo</a>}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
              {instructionFormOpen && canAddInstructions && renderInstructionForm()}
            </ShipmentSection>
          </div>
        ) : null}
      </main>
    </div>
  );
}
