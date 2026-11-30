import { AuthApiError, fetchWithAuth, parseErrorResponse } from './authApi';
import type {
  ShipmentDetails,
  ShipmentSummary,
  ShipmentWriteRequest,
} from '../types/shipment';

async function parseShipmentResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    throw new AuthApiError(await parseErrorResponse(response));
  }

  return (await response.json()) as T;
}

export async function getMyShipments(page: number, pageSize: number): Promise<ShipmentSummary[]> {
  const query = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  });
  const response = await fetchWithAuth(`/api/shipments?${query.toString()}`);

  return parseShipmentResponse<ShipmentSummary[]>(response);
}

export async function getShipment(id: string): Promise<ShipmentDetails> {
  const response = await fetchWithAuth(`/api/shipments/${encodeURIComponent(id)}`);
  return parseShipmentResponse<ShipmentDetails>(response);
}

export async function createShipment(payload: ShipmentWriteRequest): Promise<ShipmentDetails> {
  const response = await fetchWithAuth('/api/shipments', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseShipmentResponse<ShipmentDetails>(response);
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
  return parseShipmentResponse<ShipmentDetails>(response);
}
