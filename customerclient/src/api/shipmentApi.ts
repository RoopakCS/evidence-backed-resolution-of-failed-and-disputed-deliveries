import { fetchPublic, fetchWithAuth } from './authApi';
import { parseApiResponse } from './apiResponse';
import type {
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
    'Idempotency-Key': crypto.randomUUID(),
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
