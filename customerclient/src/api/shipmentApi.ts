import { fetchPublic, fetchWithAuth } from './authApi.ts';
import { parseApiResponse } from './apiResponse.ts';
import { createClientId } from '../lib/client-id.ts';
import type {
  CreateInstructionPhotoUploadUrlResponse,
  CreateInstructionRequest,
  DeliveryInstruction,
  InitiateReturnRequest,
  RescheduleRequest,
  RescheduleWriteRequest,
  ShipmentReturn,
  ShipmentDetails,
  ShipmentStatusHistory,
  PublicTrackingResponse,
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
