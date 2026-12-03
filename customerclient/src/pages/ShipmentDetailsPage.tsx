import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { ArrowLeft, CalendarDays, Camera, Clock3, ImagePlus, MapPin, Pencil, Plus, RotateCcw, X } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { getAttemptEvidence, getShipmentAttempts } from '../api/deliveryAttemptApi';
import { getAvailableEvidence } from '../lib/evidence';
import { ImageGallery } from '../components/chat/ImageGallery';
import { AuthApiError } from '../api/authApi';
import {
  createShipmentInstruction,
  getShipment,
  getShipmentHistory,
  getShipmentInstructions,
  getShipmentReschedules,
  getShipmentReturns,
  initiateShipmentReturn,
  requestShipmentReschedule,
  updateShipmentInstruction,
  uploadInstructionPhoto,
} from '../api/shipmentApi';
import { Alert } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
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
import { Textarea } from '../components/ui/textarea';
import type { LoginResponse } from '../types/auth';
import type { DeliveryAttempt, Evidence } from '../types/deliveryAttempt';
import {
  isShipmentEditable,
  type CreateInstructionRequest,
  type DeliveryInstruction,
  type InstructionType,
  type RescheduleRequest,
  type ShipmentDetails,
  type ShipmentReturn,
  type ShipmentStatus,
  type ShipmentStatusHistory,
} from '../types/shipment';

interface ShipmentDetailsPageProps {
  session: LoginResponse;
  onSignOut: () => Promise<void>;
}

type DetailSection = 'timeline' | 'attempts' | 'instructions' | 'reschedules' | 'returns';
type ActionName = 'instruction' | 'reschedule' | 'return';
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

const activeReturnStatuses = new Set(['Initiated', 'Approved', 'InTransit']);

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
  return error instanceof AuthApiError ? error.message : fallback;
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

function toLocalDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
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

function getRescheduleBadgeVariant(status: string): 'default' | 'success' | 'muted' | 'outline' {
  if (status === 'Approved') return 'success';
  if (status === 'Pending') return 'default';
  return 'outline';
}

function getReturnBadgeVariant(status: string): 'default' | 'success' | 'muted' | 'outline' {
  if (status === 'ReturnedToSender') return 'success';
  if (status === 'Initiated' || status === 'Approved' || status === 'InTransit') return 'default';
  return 'outline';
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

function EvidenceList({
  evidence,
  error,
}: {
  evidence: Evidence[];
  error?: string;
}) {
  if (evidence.length === 0 && !error) {
    return <p className="text-sm text-muted-foreground">No verified images are currently available for this attempt.</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      {error && <p className="text-sm text-destructive">{error}</p>}
      {evidence.map((item, index) => (
        <div
          key={item.evidenceId}
          className="flex flex-col gap-2 rounded-lg border border-border p-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="min-w-0">
            <p className="font-medium">{formatStatus(item.evidenceType)}</p>
            <p className="text-sm text-muted-foreground">
              {item.mediaType} · Added {formatDateTime(item.uploadedAt)}
            </p>
          </div>
          <ImageGallery
            images={evidence.map(image => ({ evidenceId: image.evidenceId, attemptId: image.attemptId, mediaType: image.mediaType, url: image.downloadUrl! }))}
            initialIndex={index}
            trigger={<Button type="button" variant="outline" size="sm">Open evidence</Button>}
          />
        </div>
      ))}
    </div>
  );
}

export function ShipmentDetailsPage({ session, onSignOut }: ShipmentDetailsPageProps) {
  const { shipmentId } = useParams();
  const [shipment, setShipment] = useState<ShipmentDetails | null>(null);
  const [history, setHistory] = useState<ShipmentStatusHistory[]>([]);
  const [attempts, setAttempts] = useState<AttemptWithEvidence[]>([]);
  const [instructions, setInstructions] = useState<DeliveryInstruction[]>([]);
  const [reschedules, setReschedules] = useState<RescheduleRequest[]>([]);
  const [returns, setReturns] = useState<ShipmentReturn[]>([]);
  const [sectionErrors, setSectionErrors] = useState<Partial<Record<DetailSection, string>>>({});
  const [pageError, setPageError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [savingAction, setSavingAction] = useState<ActionName | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const [instructionFormOpen, setInstructionFormOpen] = useState(false);
  const [editingInstructionId, setEditingInstructionId] = useState<string | null>(null);
  const [instructionDraft, setInstructionDraft] = useState<InstructionDraft>(emptyInstructionDraft);
  const [instructionError, setInstructionError] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleReason, setRescheduleReason] = useState('');
  const [rescheduleError, setRescheduleError] = useState<string | null>(null);

  const [returnReason, setReturnReason] = useState('');
  const [returnError, setReturnError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadDetails() {
      setIsLoading(true);
      setPageError(null);
      setSectionErrors({});
      setShipment(null);
      setHistory([]);
      setAttempts([]);
      setInstructions([]);
      setReschedules([]);
      setReturns([]);

      if (!shipmentId) {
        setPageError('Shipment ID is missing.');
        setIsLoading(false);
        return;
      }

      try {
        const shipmentResult = await getShipment(shipmentId);
        if (!active) return;
        setShipment(shipmentResult);

        const results = await Promise.allSettled([
          getShipmentHistory(shipmentId),
          getAttemptsWithEvidence(shipmentId),
          getShipmentInstructions(shipmentId),
          getShipmentReschedules(shipmentId),
          getShipmentReturns(shipmentId),
        ]);
        if (!active) return;

        const nextErrors: Partial<Record<DetailSection, string>> = {};
        const [historyResult, attemptsResult, instructionsResult, reschedulesResult, returnsResult] =
          results;

        if (historyResult.status === 'fulfilled') setHistory(historyResult.value);
        else nextErrors.timeline = apiErrorMessage(historyResult.reason, 'Tracking history could not be loaded.');

        if (attemptsResult.status === 'fulfilled') setAttempts(attemptsResult.value);
        else nextErrors.attempts = apiErrorMessage(attemptsResult.reason, 'Delivery attempts could not be loaded.');

        if (instructionsResult.status === 'fulfilled') setInstructions(instructionsResult.value);
        else nextErrors.instructions = apiErrorMessage(instructionsResult.reason, 'Delivery instructions could not be loaded.');

        if (reschedulesResult.status === 'fulfilled') setReschedules(reschedulesResult.value);
        else nextErrors.reschedules = apiErrorMessage(reschedulesResult.reason, 'Reschedule requests could not be loaded.');

        if (returnsResult.status === 'fulfilled') setReturns(returnsResult.value);
        else nextErrors.returns = apiErrorMessage(returnsResult.reason, 'Return requests could not be loaded.');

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

  const handlePhotoSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';
    if (!file || !shipmentId) return;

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

  const handleInstructionSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!shipmentId) return;

    const trimmedDropOff = instructionDraft.dropOffPlace.trim();
    const trimmedText = instructionDraft.instructionText.trim();
    if (!trimmedDropOff && !trimmedText) {
      setInstructionError('Enter a drop-off place or delivery instructions before saving.');
      return;
    }

    setInstructionError(null);
    setActionSuccess(null);
    setSavingAction('instruction');
    const trimmedPhotoUrl = instructionDraft.photoUrl.trim();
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
      const saved = editingInstructionId
        ? await updateShipmentInstruction(shipmentId, editingInstructionId, payload)
        : await createShipmentInstruction(shipmentId, payload);

      setInstructions((current) =>
        editingInstructionId
          ? current.map((instruction) => (instruction.id === saved.id ? saved : instruction))
          : [saved, ...current],
      );
      setInstructionFormOpen(false);
      setEditingInstructionId(null);
      setInstructionDraft(emptyInstructionDraft());
      setActionSuccess(editingInstructionId ? 'Delivery instruction updated.' : 'Delivery instruction added.');
    } catch (error) {
      setInstructionError(apiErrorMessage(error, 'Delivery instruction could not be saved.'));
    } finally {
      setSavingAction(null);
    }
  };

  const handleRescheduleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!shipmentId || !rescheduleDate) return;

    setRescheduleError(null);
    setActionSuccess(null);
    setSavingAction('reschedule');

    try {
      const created = await requestShipmentReschedule(shipmentId, {
        requestedDeliveryDate: new Date(rescheduleDate).toISOString(),
        reason: rescheduleReason.trim(),
      });
      setReschedules((current) => [created, ...current]);
      setRescheduleDate('');
      setRescheduleReason('');
      setActionSuccess('Reschedule request submitted. It will update the delivery date if approved.');
    } catch (error) {
      setRescheduleError(apiErrorMessage(error, 'Reschedule request could not be submitted.'));
    } finally {
      setSavingAction(null);
    }
  };

  const handleReturnSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!shipmentId) return;

    setReturnError(null);
    setActionSuccess(null);
    setSavingAction('return');

    try {
      const created = await initiateShipmentReturn(shipmentId, { returnReason: returnReason.trim() });
      setReturns((current) => [created, ...current]);
      setShipment((current) => (current ? { ...current, status: 'ReturnInitiated' } : current));
      setReturnReason('');
      setActionSuccess('Return request initiated.');

      try {
        const updatedHistory = await getShipmentHistory(shipmentId);
        setHistory(updatedHistory);
      } catch {
        setSectionErrors((current) => ({
          ...current,
          timeline: 'Return was initiated, but tracking history could not be refreshed.',
        }));
      }
    } catch (error) {
      setReturnError(apiErrorMessage(error, 'Return request could not be initiated.'));
    } finally {
      setSavingAction(null);
    }
  };

  const startEditingInstruction = (instruction: DeliveryInstruction) => {
    setEditingInstructionId(instruction.id);
    setInstructionDraft({
      instructionType: instruction.type,
      dropOffPlace: instruction.dropOffPlace ?? '',
      gateOrAccessCode: instruction.gateOrAccessCode ?? '',
      floor: instruction.floor ?? '',
      door: instruction.door ?? '',
      instructionText: instruction.text ?? '',
      photoUrl: instruction.photoUrl ?? '',
    });
    setInstructionError(null);
    setInstructionFormOpen(true);
  };

  const cancelInstructionForm = () => {
    setInstructionFormOpen(false);
    setEditingInstructionId(null);
    setInstructionDraft(emptyInstructionDraft());
    setInstructionError(null);
  };

  const canEditShipment = shipment ? isShipmentEditable(shipment.status) : false;
  const hasActiveReturn = returns.some((item) => activeReturnStatuses.has(item.returnStatus));
  const returnStatusLocked =
    shipment?.status === 'ReturnInitiated' ||
    shipment?.status === 'Returned' ||
    shipment?.status === 'Cancelled';
  const canRequestReturn =
    Boolean(shipment) && !returnStatusLocked && !hasActiveReturn && !sectionErrors.returns;

  const renderInstructionForm = () => (
    <form onSubmit={handleInstructionSubmit} className="mt-5 rounded-xl border border-border p-4 sm:p-5">
      <FieldSet>
        <FieldLegend>{editingInstructionId ? 'Edit instruction' : 'New delivery instruction'}</FieldLegend>
        <FieldGroup className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="instruction-type">Instruction type</FieldLabel>
            <select
              id="instruction-type"
              className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
              value={instructionDraft.instructionType}
              onChange={(event) =>
                setInstructionDraft((current) => ({
                  ...current,
                  instructionType: event.target.value as InstructionType,
                }))
              }
            >
              {instructionTypes.map((type) => (
                <option key={type} value={type}>{formatStatus(type)}</option>
              ))}
            </select>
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
          <div className="grid grid-cols-2 gap-4">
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
            <input
              ref={cameraInputRef}
              id="instruction-photo-camera"
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={handlePhotoSelected}
              disabled={uploadingPhoto || savingAction !== null}
            />
            <div className="flex flex-wrap items-center gap-3">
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
                onClick={() => cameraInputRef.current?.click()}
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
              <div className="mt-3 flex items-center gap-3 rounded-xl border border-border p-3">
                <img
                  src={getSafeExternalUrl(instructionDraft.photoUrl) ?? undefined}
                  alt="Selected drop-off spot"
                  className="size-16 rounded-lg border border-border object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">Drop-off spot photo attached</p>
                  <p className="truncate text-xs text-muted-foreground">{instructionDraft.photoUrl}</p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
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
      {instructionError && <p className="mt-3 text-sm text-destructive" role="alert">{instructionError}</p>}
      <div className="mt-5 flex flex-col-reverse justify-end gap-3 sm:flex-row">
        <Button
          type="button"
          variant="outline"
          onClick={cancelInstructionForm}
          disabled={uploadingPhoto || savingAction !== null}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={uploadingPhoto || savingAction !== null}>
          {savingAction === 'instruction' ? 'Saving…' : editingInstructionId ? 'Save instruction' : 'Add instruction'}
        </Button>
      </div>
    </form>
  );

  return (
    <div className="min-h-svh bg-page-background portal-shell">
      <a
        href="#main-content"
        className="sr-only z-50 rounded-xl bg-background px-4 py-3 font-semibold text-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:ring-[3px] focus:ring-ring/20"
      >
        Skip to content
      </a>
      <PortalHeader session={session} activePage="shipments" onSignOut={onSignOut} />

      <main
        id="main-content"
        className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8 lg:py-12"
      >
        <Button asChild variant="ghost" className="mb-5 px-0">
          <Link to="/shipments">
            <ArrowLeft data-icon="inline-start" aria-hidden="true" />
            My shipments
          </Link>
        </Button>

        {isLoading ? (
          <p className="py-16 text-center text-sm text-muted-foreground" role="status">
            Loading shipment details…
          </p>
        ) : pageError ? (
          <SectionError message={pageError} onRetry={retryLoad} />
        ) : shipment ? (
          <div className="flex flex-col gap-6">
            {actionSuccess && <Alert variant="success" role="status">{actionSuccess}</Alert>}

            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="mb-2 text-sm font-semibold text-docket-accent">SHIPMENT DETAILS</p>
                <h1 className="break-all font-display text-3xl font-bold tracking-[-0.04em] sm:text-4xl">
                  {shipment.trackingNumber}
                </h1>
                <p className="mt-2 text-muted-foreground">
                  Delivery information and activity for this shipment.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Badge variant={statusBadgeVariant(shipment.status)}>{formatStatus(shipment.status)}</Badge>
                {canEditShipment && (
                  <Button asChild variant="outline">
                    <Link to={`/shipments/${shipment.id}/edit`}>
                      <Pencil data-icon="inline-start" aria-hidden="true" />
                      Edit shipment
                    </Link>
                  </Button>
                )}
              </div>
            </div>

            <Card>
              <CardHeader>
                <CardTitle>Delivery summary</CardTitle>
                <CardDescription>Recipient and destination details for this shipment.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <p className="text-sm text-muted-foreground">Your recipient requirements</p>
                  <p className="mt-1 font-semibold">Signature: {shipment.requireRecipientSignature ? 'Required' : 'Not required'}</p>
                  <p className="text-sm">ID verification: {shipment.requireRecipientIdVerification ? 'Required' : 'Not required'}</p>
                  <p className="text-sm">Alternate recipient: {shipment.allowAlternateRecipient && !shipment.requireRecipientIdVerification ? 'Permitted' : 'Not permitted'}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Recipient</p>
                  <p className="mt-1 font-semibold">{shipment.recipientName}</p>
                  <p className="text-sm text-muted-foreground">{shipment.recipientPhone}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Delivery address</p>
                  <p className="mt-1 font-semibold">{shipment.addressLine1}</p>
                  {shipment.addressLine2 && <p className="text-sm">{shipment.addressLine2}</p>}
                  <p className="text-sm text-muted-foreground">
                    {[shipment.city, shipment.state, shipment.postalCode].filter(Boolean).join(', ')}
                  </p>
                  <p className="text-sm text-muted-foreground">{shipment.country}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Expected delivery</p>
                  <p className="mt-1 font-semibold">{formatDateTime(shipment.expectedDeliveryDate)}</p>
                  <p className="mt-3 text-sm text-muted-foreground">Shipment created</p>
                  <p className="font-medium">{formatDateTime(shipment.createdAt)}</p>
                </div>
              </CardContent>
            </Card>

            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Clock3 aria-hidden="true" />
                    Tracking timeline
                  </CardTitle>
                  <CardDescription>Status updates recorded for this shipment.</CardDescription>
                </CardHeader>
                <CardContent>
                  {sectionErrors.timeline ? (
                    <SectionError message={sectionErrors.timeline} onRetry={retryLoad} />
                  ) : history.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No tracking updates have been recorded yet.</p>
                  ) : (
                    <ol className="flex flex-col">
                      {history.map((item, index) => (
                        <li key={item.id} className="relative flex gap-4 pb-6 last:pb-0">
                          <span className="relative flex w-3 shrink-0 justify-center">
                            {index < history.length - 1 && (
                              <span className="absolute top-3 h-full w-px bg-border" aria-hidden="true" />
                            )}
                            <span
                              className="relative mt-1 size-2.5 rounded-full bg-docket-accent ring-4 ring-background"
                              aria-hidden="true"
                            />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <Badge variant={statusBadgeVariant(item.status)}>{formatStatus(item.status)}</Badge>
                              <time className="text-sm text-muted-foreground" dateTime={item.occurredAt}>
                                {formatDateTime(item.occurredAt)}
                              </time>
                            </div>
                            {item.note && <p className="mt-2 text-sm">{item.note}</p>}
                            {item.location && (
                              <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
                                <MapPin aria-hidden="true" />
                                {item.location}
                              </p>
                            )}
                          </div>
                        </li>
                      ))}
                    </ol>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Delivery attempts</CardTitle>
                  <CardDescription>Recorded delivery outcomes and supporting evidence.</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  {sectionErrors.attempts ? (
                    <SectionError message={sectionErrors.attempts} onRetry={retryLoad} />
                  ) : attempts.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No delivery attempts have been recorded yet.</p>
                  ) : (
                    attempts.map((attempt) => (
                      <article key={attempt.attemptId} className="rounded-xl border border-border p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="font-semibold">
                              {attempt.result === 'Delivered' ? 'Delivery completed' : 'Delivery attempt'}
                            </p>
                            <time className="text-sm text-muted-foreground" dateTime={attempt.capturedAt}>
                              {formatDateTime(attempt.capturedAt)}
                            </time>
                          </div>
                          <Badge variant={attempt.result === 'Delivered' ? 'success' : 'outline'}>
                            {formatStatus(attempt.result)}
                          </Badge>
                        </div>
                        {attempt.failureReason && (
                          <p className="mt-3 text-sm">
                            <span className="font-medium">Reason:</span> {formatStatus(attempt.failureReason)}
                          </p>
                        )}
                        {attempt.attemptNote && <p className="mt-2 text-sm">{attempt.attemptNote}</p>}
                        <div className="mt-4 border-t border-border pt-4">
                          <p className="mb-3 text-sm font-semibold">Evidence</p>
                          <EvidenceList evidence={attempt.evidence} error={attempt.evidenceLoadError} />
                        </div>
                      </article>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <CardTitle>Delivery instructions</CardTitle>
                  <CardDescription>Manage notes for the driver before the shipment is completed.</CardDescription>
                </div>
                {canEditShipment && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setEditingInstructionId(null);
                      setInstructionDraft(emptyInstructionDraft());
                      setInstructionFormOpen(true);
                      setInstructionError(null);
                    }}
                    disabled={savingAction !== null || Boolean(sectionErrors.instructions)}
                  >
                    <Plus data-icon="inline-start" aria-hidden="true" />
                    Add instruction
                  </Button>
                )}
              </CardHeader>
              <CardContent>
                {sectionErrors.instructions ? (
                  <SectionError message={sectionErrors.instructions} onRetry={retryLoad} />
                ) : instructions.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No delivery instructions have been added.</p>
                ) : (
                  <div className="flex flex-col gap-3">
                    {instructions.map((instruction) => (
                      <article key={instruction.id} className="rounded-xl border border-border p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-semibold">{formatStatus(instruction.type)}</h3>
                              <Badge variant={instruction.status === 'Completed' ? 'success' : 'muted'}>
                                {formatStatus(instruction.status)}
                              </Badge>
                            </div>
                            <p className="mt-1 text-sm">{instruction.dropOffPlace}</p>
                          </div>
                          {canEditShipment && instruction.status !== 'Completed' && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => startEditingInstruction(instruction)}
                              disabled={savingAction !== null}
                            >
                              <Pencil data-icon="inline-start" aria-hidden="true" />
                              Edit
                            </Button>
                          )}
                        </div>
                        {(instruction.gateOrAccessCode || instruction.floor || instruction.door) && (
                          <p className="mt-3 text-sm text-muted-foreground">
                            {[
                              instruction.gateOrAccessCode && `Access code: ${instruction.gateOrAccessCode}`,
                              instruction.floor && `Floor: ${instruction.floor}`,
                              instruction.door && `Door: ${instruction.door}`,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        )}
                        {instruction.text && <p className="mt-2 whitespace-pre-wrap text-sm">{instruction.text}</p>}
                        {getSafeExternalUrl(instruction.photoUrl) && (
                          <a
                            className="mt-2 inline-block text-sm font-medium text-docket-accent underline underline-offset-2"
                            href={getSafeExternalUrl(instruction.photoUrl) ?? undefined}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Open instruction photo
                          </a>
                        )}
                      </article>
                    ))}
                  </div>
                )}
                {instructionFormOpen && canEditShipment && renderInstructionForm()}
              </CardContent>
            </Card>

            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Request a reschedule</CardTitle>
                  <CardDescription>
                    Choose a future delivery time. A request updates the delivery date only after approval.
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-5">
                  {sectionErrors.reschedules ? (
                    <SectionError message={sectionErrors.reschedules} onRetry={retryLoad} />
                  ) : reschedules.length > 0 ? (
                    <div className="flex flex-col gap-3">
                      {reschedules.map((request) => (
                        <article key={request.requestId} className="rounded-xl border border-border p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <Badge variant={getRescheduleBadgeVariant(request.status)}>
                              {formatStatus(request.status)}
                            </Badge>
                            <time className="text-sm text-muted-foreground" dateTime={request.requestedAt}>
                              Requested {formatDateTime(request.requestedAt)}
                            </time>
                          </div>
                          <p className="mt-3 flex items-center gap-2 text-sm font-medium">
                            <CalendarDays aria-hidden="true" />
                            Requested for {formatDateTime(request.requestedDeliveryDate)}
                          </p>
                          <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{request.reason}</p>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">No reschedule requests yet.</p>
                  )}

                  {canEditShipment && !sectionErrors.reschedules && (
                    <form onSubmit={handleRescheduleSubmit} className="border-t border-border pt-5">
                      <FieldGroup>
                        <Field>
                          <FieldLabel htmlFor="reschedule-date">New delivery date and time</FieldLabel>
                          <Input
                            id="reschedule-date"
                            type="datetime-local"
                            min={toLocalDateTime(new Date().toISOString())}
                            value={rescheduleDate}
                            onChange={(event) => {
                              setRescheduleDate(event.target.value);
                              setRescheduleError(null);
                            }}
                            required
                            disabled={savingAction !== null}
                          />
                          <FieldDescription>Enter the time in your local time zone.</FieldDescription>
                        </Field>
                        <Field>
                          <FieldLabel htmlFor="reschedule-reason">Reason</FieldLabel>
                          <Textarea
                            id="reschedule-reason"
                            value={rescheduleReason}
                            onChange={(event) => {
                              setRescheduleReason(event.target.value);
                              setRescheduleError(null);
                            }}
                            maxLength={500}
                            rows={3}
                            required
                            disabled={savingAction !== null}
                          />
                        </Field>
                      </FieldGroup>
                      {rescheduleError && <p className="mt-3 text-sm text-destructive" role="alert">{rescheduleError}</p>}
                      <Button type="submit" className="mt-4" disabled={savingAction !== null}>
                        {savingAction === 'reschedule' ? 'Submitting…' : 'Submit reschedule request'}
                      </Button>
                    </form>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Initiate a return</CardTitle>
                  <CardDescription>Start a return request for this shipment.</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-5">
                  {sectionErrors.returns ? (
                    <SectionError message={sectionErrors.returns} onRetry={retryLoad} />
                  ) : returns.length > 0 ? (
                    <div className="flex flex-col gap-3">
                      {returns.map((item) => (
                        <article key={item.returnId} className="rounded-xl border border-border p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <Badge variant={getReturnBadgeVariant(item.returnStatus)}>
                              {formatStatus(item.returnStatus)}
                            </Badge>
                            <time className="text-sm text-muted-foreground" dateTime={item.initiatedAt}>
                              Started {formatDateTime(item.initiatedAt)}
                            </time>
                          </div>
                          <p className="mt-3 whitespace-pre-wrap text-sm">{item.returnReason}</p>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">No return requests yet.</p>
                  )}

                  {canRequestReturn && (
                    <form onSubmit={handleReturnSubmit} className="border-t border-border pt-5">
                      <Field>
                        <FieldLabel htmlFor="return-reason">Reason for return</FieldLabel>
                        <Textarea
                          id="return-reason"
                          value={returnReason}
                          onChange={(event) => {
                            setReturnReason(event.target.value);
                            setReturnError(null);
                          }}
                          maxLength={500}
                          rows={3}
                          required
                          disabled={savingAction !== null}
                        />
                        <FieldDescription>
                          Starting a return changes the shipment status to Return initiated.
                        </FieldDescription>
                      </Field>
                      {returnError && <p className="mt-3 text-sm text-destructive" role="alert">{returnError}</p>}
                      <Button type="submit" variant="outline" className="mt-4" disabled={savingAction !== null}>
                        <RotateCcw data-icon="inline-start" aria-hidden="true" />
                        {savingAction === 'return' ? 'Starting return…' : 'Initiate return'}
                      </Button>
                    </form>
                  )}
                  {!sectionErrors.returns && !canRequestReturn && (
                    <p className="border-t border-border pt-4 text-sm text-muted-foreground">
                      {hasActiveReturn
                        ? 'A return is already in progress for this shipment.'
                        : 'A return cannot be initiated in the current shipment status.'}
                    </p>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        ) : null}
      </main>
    </div>
  );
}
