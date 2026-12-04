export interface ShipmentFormValues {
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

export type ShipmentFormErrors = Partial<Record<keyof ShipmentFormValues, string>>;

export const shipmentSteps: { title: string; description: string; fields: (keyof ShipmentFormValues)[] }[] = [
  { title: 'Recipient', description: 'Who is receiving this parcel?', fields: ['recipientName', 'recipientPhone'] },
  { title: 'Delivery address', description: 'Where should this parcel be delivered?', fields: ['addressLine1', 'addressLine2', 'city', 'state', 'postalCode', 'country'] },
  { title: 'Delivery time', description: 'Set the expected delivery date and time.', fields: ['expectedDeliveryDate'] },
  { title: 'Requirements', description: 'Choose how the parcel should be handed over.', fields: [] },
];

export function validateShipmentForm(values: ShipmentFormValues, fields: readonly (keyof ShipmentFormValues)[] = shipmentSteps.flatMap(step => step.fields)): ShipmentFormErrors {
  const errors: ShipmentFormErrors = {};
  const limits: Partial<Record<keyof ShipmentFormValues, number>> = {
    recipientName: 150, recipientPhone: 20, addressLine1: 200, addressLine2: 200,
    city: 100, state: 100, postalCode: 20, country: 100,
  };
  for (const field of fields) {
    const value = values[field].trim();
    if (!value && field !== 'addressLine2') errors[field] = 'This field is required.';
    const limit = limits[field];
    if (limit && value.length > limit) errors[field] = `Must be ${limit} characters or fewer.`;
    if (field === 'expectedDeliveryDate' && value && Number.isNaN(new Date(value).getTime())) {
      errors[field] = 'Enter a valid delivery date and time.';
    }
  }
  return errors;
}

export function firstShipmentErrorStep(errors: ShipmentFormErrors): number {
  const index = shipmentSteps.findIndex(step => step.fields.some(field => Boolean(errors[field])));
  return index < 0 ? shipmentSteps.length - 1 : index;
}
