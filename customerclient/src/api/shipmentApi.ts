import { fetchPublic, fetchWithAuth } from './authApi.ts';
import { parseApiResponse } from './apiResponse.ts';
import { createClientId } from '../lib/client-id.ts';
import type {
  CreateInstructionPhotoUploadUrlResponse,
  CreateInstructionAudioUploadUrlResponse,
  CreateInstructionRequest,
  DeliveryInstruction,
  InitiateReturnRequest,
  RescheduleRequest,
  RescheduleWriteRequest,
  ShipmentReturn,
  ShipmentDetails,
  ShipmentStatusHistory,
  PublicTrackingResponse,
  PublicSharePreview,
  ShareLinkResponse,
  ShipmentSummary,
  ShipmentWriteRequest,
  UpdateInstructionRequest,
} from '../types/shipment';

function mutationHeaders(): HeadersInit {
  return {
    'Content-Type': 'application/json',
    'Idempotency-Key': createClientId(),
  };
}

export async function getMyShipments(page: number, pageSize: number): Promise<ShipmentSummary[]> {
  const query = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  });
  const response = await fetchWithAuth(`/api/shipments?${query.toString()}`);

  return parseApiResponse<ShipmentSummary[]>(response);
}

export async function getShipment(id: string): Promise<ShipmentDetails> {
  const response = await fetchWithAuth(`/api/shipments/${encodeURIComponent(id)}`);
  return parseApiResponse<ShipmentDetails>(response);
}

export async function trackShipment(trackingNumber: string): Promise<PublicTrackingResponse> {
  const response = await fetchPublic(
    `/api/shipments/track/${encodeURIComponent(trackingNumber.trim())}`,
  );
  return parseApiResponse<PublicTrackingResponse>(response);
}

export async function getShipmentHistory(id: string): Promise<ShipmentStatusHistory[]> {
  const response = await fetchWithAuth(`/api/shipments/${encodeURIComponent(id)}/history`);
  return parseApiResponse<ShipmentStatusHistory[]>(response);
}

export async function getShipmentInstructions(id: string): Promise<DeliveryInstruction[]> {
  const response = await fetchWithAuth(`/api/shipments/${encodeURIComponent(id)}/instructions`);
  return parseApiResponse<DeliveryInstruction[]>(response);
}

export async function createShipmentInstruction(
  id: string,
  payload: CreateInstructionRequest,
): Promise<DeliveryInstruction> {
  const response = await fetchWithAuth(`/api/shipments/${encodeURIComponent(id)}/instructions`, {
    method: 'POST',
    headers: mutationHeaders(),
    body: JSON.stringify(payload),
  });
  return parseApiResponse<DeliveryInstruction>(response);
}

export async function updateShipmentInstruction(
  shipmentId: string,
  instructionId: string,
  payload: UpdateInstructionRequest,
): Promise<DeliveryInstruction> {
  const response = await fetchWithAuth(
    `/api/shipments/${encodeURIComponent(shipmentId)}/instructions/${encodeURIComponent(instructionId)}`,
    {
      method: 'PUT',
      headers: mutationHeaders(),
      body: JSON.stringify(payload),
    },
  );
  return parseApiResponse<DeliveryInstruction>(response);
}

export async function uploadInstructionPhoto(shipmentId: string, file: File): Promise<string> {
  const mediaType = file.type || 'image/jpeg';
  const ticketResponse = await fetchWithAuth(
    `/api/shipments/${encodeURIComponent(shipmentId)}/instructions/photo-upload-url`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: file.name || 'dropoff-spot.jpg',
        mediaType,
      }),
    },
  );
  const uploadTicket = await parseApiResponse<CreateInstructionPhotoUploadUrlResponse>(ticketResponse);

  const formData = new FormData();
  for (const [key, value] of Object.entries(uploadTicket.formFields)) {
    formData.append(key, value);
  }
  formData.append('file', file);

  const uploadResponse = await fetch(uploadTicket.uploadUrl, {
    method: uploadTicket.httpMethod || 'POST',
    body: formData,
  });

  if (!uploadResponse.ok) {
    throw new Error('Photo upload failed. Please try again.');
  }

  try {
    const uploadedPayload = (await uploadResponse.json()) as { secure_url?: string };
    if (uploadedPayload.secure_url) {
      return uploadedPayload.secure_url;
    }
  } catch {
    // Fall back to the pre-computed photoUrl from the upload ticket if the host returns no JSON body.
  }

  return uploadTicket.photoUrl;
}

export async function uploadInstructionAudio(shipmentId: string, file: File): Promise<string> {
  const ticketResponse = await fetchWithAuth(
    `/api/shipments/${encodeURIComponent(shipmentId)}/instructions/audio-upload-url`,
    {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName: file.name, mediaType: file.type.split(';')[0] }),
    },
  );
  const ticket = await parseApiResponse<CreateInstructionAudioUploadUrlResponse>(ticketResponse);
  const body = new FormData();
  for (const [key, value] of Object.entries(ticket.formFields)) body.append(key, value);
  body.append('file', file);
  let response: Response;
  try { response = await fetch(ticket.uploadUrl, { method: ticket.httpMethod || 'POST', body }); }
  catch { throw new Error('Voice recording could not be uploaded. Check your connection and try saving again. Your recording is still here.'); }
  if (!response.ok) throw new Error('Voice recording could not be uploaded. Try saving again. Your recording is still here.');
  // A successful upload with no JSON body still has the URL issued in the ticket.
  const uploaded: { secure_url?: string } | null = await response.json().catch(() => null);
  return uploaded?.secure_url || ticket.audioUrl;
}

export async function getShipmentReschedules(id: string): Promise<RescheduleRequest[]> {
  const response = await fetchWithAuth(`/api/shipments/${encodeURIComponent(id)}/reschedules`);
  return parseApiResponse<RescheduleRequest[]>(response);
}

export async function requestShipmentReschedule(
  id: string,
  payload: RescheduleWriteRequest,
): Promise<RescheduleRequest> {
  const response = await fetchWithAuth(`/api/shipments/${encodeURIComponent(id)}/reschedules`, {
    method: 'POST',
    headers: mutationHeaders(),
    body: JSON.stringify(payload),
  });
  return parseApiResponse<RescheduleRequest>(response);
}

export async function getShipmentReturns(id: string): Promise<ShipmentReturn[]> {
  const response = await fetchWithAuth(`/api/shipments/${encodeURIComponent(id)}/returns`);
  return parseApiResponse<ShipmentReturn[]>(response);
}

export async function initiateShipmentReturn(
  id: string,
  payload: InitiateReturnRequest,
): Promise<ShipmentReturn> {
  const response = await fetchWithAuth(`/api/shipments/${encodeURIComponent(id)}/returns`, {
    method: 'POST',
    headers: mutationHeaders(),
    body: JSON.stringify(payload),
  });
  return parseApiResponse<ShipmentReturn>(response);
}

export async function createShipment(payload: ShipmentWriteRequest): Promise<ShipmentDetails> {
  const response = await fetchWithAuth('/api/shipments', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseApiResponse<ShipmentDetails>(response);
}

export async function updateShipment(
  id: string,
  payload: ShipmentWriteRequest,
): Promise<ShipmentDetails> {
  const response = await fetchWithAuth(`/api/shipments/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseApiResponse<ShipmentDetails>(response);
}

export async function getSharePreview(token: string): Promise<PublicSharePreview> {
  const response = await fetchPublic(`/api/shipments/share/${encodeURIComponent(token.trim())}`);
  return parseApiResponse<PublicSharePreview>(response);
}

export async function claimShareLink(token: string): Promise<ShipmentDetails> {
  const response = await fetchWithAuth(`/api/shipments/share/${encodeURIComponent(token.trim())}/claim`, {
    method: 'POST',
  });
  return parseApiResponse<ShipmentDetails>(response);
}

export async function regenerateShareLink(shipmentId: string): Promise<ShareLinkResponse> {
  const response = await fetchWithAuth(`/api/shipments/${encodeURIComponent(shipmentId)}/share-link/regenerate`, {
    method: 'POST',
  });
  return parseApiResponse<ShareLinkResponse>(response);
}

export async function revokeShareLink(shipmentId: string): Promise<ShareLinkResponse> {
  const response = await fetchWithAuth(`/api/shipments/${encodeURIComponent(shipmentId)}/share-link`, {
    method: 'DELETE',
  });
  return parseApiResponse<ShareLinkResponse>(response);
}
