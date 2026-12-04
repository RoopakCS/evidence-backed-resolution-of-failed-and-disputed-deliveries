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

export type ShipmentCallerRole = 'Sender' | 'Receiver' | 'Staff' | 'Driver' | 'Customer';

export interface ShipmentSummary {
  id: string;
  trackingNumber: string;
  customerId: string;
  receiverId?: string | null;
  isReceiverClaimed?: boolean;
  callerRole?: ShipmentCallerRole;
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
  requireRecipientSignature: boolean;
  requireRecipientIdVerification: boolean;
  allowAlternateRecipient: boolean;
  receiverClaimedAt?: string | null;
  shareToken?: string | null;
  recipientPhone: string;
  addressLine1: string;
  addressLine2: string | null;
  latitude: number | null;
  longitude: number | null;
  updatedAt: string;
}

export interface PublicSharePreview {
  trackingNumber: string;
  status: ShipmentStatus;
  statusUpdatedAt: string;
  statusAge: string;
  expectedDeliveryDate: string;
  city: string;
  state: string;
  country: string;
  isClaimed: boolean;
  history: ShipmentStatusHistory[];
}

export interface ShareLinkResponse {
  shipmentId: string;
  shareToken: string | null;
  shareTokenCreatedAt: string | null;
  isReceiverClaimed: boolean;
}

export interface ShipmentWriteRequest {
  requireRecipientSignature?: boolean;
  requireRecipientIdVerification?: boolean;
  allowAlternateRecipient?: boolean;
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

export interface ShipmentStatusHistory {
  id: string;
  status: ShipmentStatus;
  note: string | null;
  location: string | null;
  occurredAt: string;
}

export interface PublicTrackingResponse {
  trackingNumber: string;
  status: ShipmentStatus;
  statusUpdatedAt: string;
  statusAge: string;
  expectedDeliveryDate: string;
  city: string;
  state: string;
  country: string;
  history: ShipmentStatusHistory[];
}

export type InstructionType =
  | 'DeliveryLocation'
  | 'ContactPreference'
  | 'DeliveryTime'
  | 'SpecialHandling'
  | 'Other';

export type InstructionStatus = 'Pending' | 'Followed' | 'NotFollowed' | 'Completed';

export interface DeliveryInstruction {
  id: string;
  shipmentId: string;
  type: InstructionType;
  dropOffPlace: string | null;
  gateOrAccessCode: string | null;
  floor: string | null;
  door: string | null;
  text: string | null;
  photoUrl: string | null;
  audioUrl?: string | null;
  status: InstructionStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CreateInstructionRequest {
  instructionType: InstructionType;
  dropOffPlace?: string;
  gateOrAccessCode: string;
  floor: string;
  door: string;
  instructionText: string;
  photoUrl?: string | null;
  audioUrl?: string | null;
}

export interface CreateInstructionPhotoUploadUrlResponse {
  uploadUrl: string;
  httpMethod: string;
  formFields: Record<string, string>;
  expiresAt: string;
  photoUrl: string;
}

export interface CreateInstructionAudioUploadUrlResponse {
  uploadUrl: string;
  httpMethod: string;
  formFields: Record<string, string>;
  expiresAt: string;
  audioUrl: string;
}

export type UpdateInstructionRequest = CreateInstructionRequest;

export type RescheduleStatus = 'Pending' | 'Approved' | 'Rejected' | 'Cancelled';

export interface RescheduleRequest {
  requestId: string;
  shipmentId: string;
  requestedDeliveryDate: string;
  reason: string;
  status: RescheduleStatus;
  requestedAt: string;
  processedAt: string | null;
  processedByUserId: string | null;
}

export interface RescheduleWriteRequest {
  requestedDeliveryDate: string;
  reason: string;
}

export type ReturnStatus =
  | 'Initiated'
  | 'Approved'
  | 'InTransit'
  | 'ReturnedToSender'
  | 'Cancelled';

export interface ShipmentReturn {
  returnId: string;
  shipmentId: string;
  returnReason: string;
  returnStatus: ReturnStatus;
  initiatedAt: string;
  completedAt: string | null;
  updatedAt: string;
}

export interface InitiateReturnRequest {
  returnReason: string;
}

export function isShipmentEditable(status: ShipmentStatus): boolean {
  return !['Delivered', 'ReturnInitiated', 'Returned', 'Cancelled'].includes(status);
}
