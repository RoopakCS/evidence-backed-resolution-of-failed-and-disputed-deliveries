export type ShipmentStatus =
  | 'Created'
  | 'Pending'
  | 'InTransit'
  | 'OutForDelivery'
  | 'Delivered'
  | 'DeliveryFailed'
  | 'Rescheduled'
  | 'ReturnInitiated'
  | 'Returned'
  | 'Cancelled';

export interface ShipmentSummary {
  id: string;
  trackingNumber: string;
  customerId: string;
  recipientName: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  status: ShipmentStatus;
  expectedDeliveryDate: string;
  createdAt: string;
}

export interface ShipmentDetails extends ShipmentSummary {
  recipientPhone: string;
  addressLine1: string;
  addressLine2: string | null;
  latitude: number | null;
  longitude: number | null;
  updatedAt: string;
}

export interface ShipmentWriteRequest {
  recipientName: string;
  recipientPhone: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  expectedDeliveryDate: string;
}

export function isShipmentEditable(status: ShipmentStatus): boolean {
  return !['Delivered', 'ReturnInitiated', 'Returned', 'Cancelled'].includes(status);
}
