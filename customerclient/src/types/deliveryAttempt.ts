export type AttemptResult = 'Delivered' | 'Failed';

export type FailureReason =
  | 'RecipientUnavailable'
  | 'AddressIssue'
  | 'AccessBlocked'
  | 'RecipientRefused'
  | 'Other';

export type EvidenceType = 'DeliveryPhoto' | 'LocationProof' | 'Signature' | 'Audio' | 'Other';

export interface Evidence {
  evidenceId: string;
  attemptId: string;
  evidenceType: EvidenceType;
  mediaType: string;
  contentHash: string;
  uploadedAt: string;
  downloadUrl: string | null;
}

export interface DeliveryAttempt {
  attemptId: string;
  shipmentId: string;
  driverId: string;
  result: AttemptResult;
  failureReason: FailureReason | null;
  attemptNote: string | null;
  latitude: number | null;
  longitude: number | null;
  capturedAt: string;
  receivedAt: string;
  createdAt: string;
  evidence: Evidence[];
}
