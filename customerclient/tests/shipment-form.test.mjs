import test from 'node:test';
import assert from 'node:assert/strict';
import { firstShipmentErrorStep, shipmentSteps, validateShipmentForm } from '../src/lib/shipment-form.ts';

const empty = () => Object.fromEntries(shipmentSteps.flatMap(step => step.fields).map(field => [field, '']));

test('recipient step validates only recipient fields while later steps are empty', () => {
  const values = { ...empty(), recipientName: 'Recipient', recipientPhone: '5550100' };
  assert.deepEqual(validateShipmentForm(values, shipmentSteps[0].fields), {});
  assert.equal(firstShipmentErrorStep(validateShipmentForm(values)), 1);
});

test('address step permits the optional address line and validates required and overlong fields', () => {
  const values = { ...empty(), addressLine1: 'Street', city: 'City', state: 'State', postalCode: '10001', country: 'Country' };
  assert.deepEqual(validateShipmentForm(values, shipmentSteps[1].fields), {});
  const errors = validateShipmentForm({ ...values, city: ' ', addressLine2: 'a'.repeat(201) }, shipmentSteps[1].fields);
  assert.equal(errors.city, 'This field is required.');
  assert.equal(errors.addressLine2, 'Must be 200 characters or fewer.');
});

test('delivery time rejects missing and invalid dates', () => {
  assert.ok(validateShipmentForm(empty(), shipmentSteps[2].fields).expectedDeliveryDate);
  assert.ok(validateShipmentForm({ ...empty(), expectedDeliveryDate: 'invalid' }, shipmentSteps[2].fields).expectedDeliveryDate);
  assert.deepEqual(validateShipmentForm({ ...empty(), expectedDeliveryDate: '2026-12-10T14:30' }, shipmentSteps[2].fields), {});
});

test('final validation finds earlier invalid fields and server errors route to their step', () => {
  const values = { ...empty(), recipientName: 'Recipient', recipientPhone: '5550100', addressLine1: 'Street', city: 'City', state: 'State', postalCode: '10001', country: 'Country', expectedDeliveryDate: '2026-12-10T14:30' };
  assert.deepEqual(validateShipmentForm(values), {});
  assert.equal(firstShipmentErrorStep({ recipientName: 'Invalid', country: 'Invalid' }), 0);
  assert.equal(firstShipmentErrorStep({ country: 'Invalid' }), 1);
  assert.equal(firstShipmentErrorStep({ expectedDeliveryDate: 'Invalid' }), 2);
  assert.equal(firstShipmentErrorStep(validateShipmentForm({ ...values, recipientPhone: ' ' })), 0);
});
