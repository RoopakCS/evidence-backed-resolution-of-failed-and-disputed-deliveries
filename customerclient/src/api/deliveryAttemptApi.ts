import { fetchWithAuth } from './authApi';
import { parseApiResponse } from './apiResponse';
import type { DeliveryAttempt, Evidence } from '../types/deliveryAttempt';

export async function getShipmentAttempts(shipmentId: string): Promise<DeliveryAttempt[]> {
  const response = await fetchWithAuth(
    `/api/attempts/shipment/${encodeURIComponent(shipmentId)}`,
  );
  return parseApiResponse<DeliveryAttempt[]>(response);
}

export async function getAttemptEvidence(attemptId: string): Promise<Evidence[]> {
  const response = await fetchWithAuth(`/api/evidence/attempt/${encodeURIComponent(attemptId)}`);
  return parseApiResponse<Evidence[]>(response);
}
