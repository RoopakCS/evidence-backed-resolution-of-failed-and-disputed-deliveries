import { getAdminJson, type DriverProfile, type Shipment, type UserProfile } from './admin-api'

export interface DispatchRecord {
  shipmentId: string
  latestAssignmentId: string
  trackingNumber: string
  recipientName: string
  stage: 'Assigned' | 'Reassigned' | 'AwaitingReturn' | 'ReturnedToHub' | 'AwaitingReassignment' | 'Delivered'
  deliveryHeld?: boolean
  revision: number
}
export interface AvailableDriver extends UserProfile {
  vehicleType: string
  vehicleRegistrationNumber: string
}
export const dispatchStages = ['Assigned', 'Reassigned', 'AwaitingReturn', 'ReturnedToHub', 'AwaitingReassignment', 'Delivered'] as const

async function allShipments() {
  const shipments: Shipment[] = []
  for (let page = 1; ; page++) {
    const items = await getAdminJson<Shipment[]>(`/api/shipments?page=${page}&pageSize=100`)
    shipments.push(...items)
    if (items.length < 100) return shipments
  }
}
export async function loadDispatch() {
  const [shipments, users, profiles, stages] = await Promise.all([
    allShipments(),
    getAdminJson<UserProfile[]>('/api/users?role=Driver&isActive=true'),
    getAdminJson<DriverProfile[]>('/api/drivers'),
    Promise.all(dispatchStages.map(stage => getAdminJson<DispatchRecord[]>(`/api/dispatch/shipments?stage=${stage}`))),
  ])
  const drivers: AvailableDriver[] = profiles.flatMap(profile => {
    const user = users.find(user => user.id === profile.userId && user.isActive && user.role === 'Driver')
    return user && profile.verificationStatus === 'Verified' && profile.availabilityStatus === 'Available'
      ? [{ ...user, vehicleType: profile.vehicleType, vehicleRegistrationNumber: profile.vehicleRegistrationNumber }] : []
  }).sort((a, b) => a.firstName.localeCompare(b.firstName))
  const driverAccounts = users.filter(user => user.isActive && user.role === 'Driver')
    .map(user => ({ ...user, profile: profiles.find(profile => profile.userId === user.id) }))
  return { shipments, drivers, driverAccounts, dispatch: stages.flat() }
}

const initialStatuses = new Set(['Created', 'Pending', 'InTransit', 'OutForDelivery', 'Rescheduled'])
export function canAssign(shipment: Shipment, dispatch?: DispatchRecord) {
  if (dispatch?.deliveryHeld) return false
  return dispatch ? dispatch.stage === 'AwaitingReassignment' : initialStatuses.has(shipment.status)
}

export function newActionKey() {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID()
  return Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
}
