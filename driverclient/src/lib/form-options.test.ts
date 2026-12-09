import { describe, expect, it } from 'vitest'
import { phoneWithCode, splitPhone } from '../../../pwa/form-options'

describe('phone country codes', () => {
  it('combines a selected code with the national number', () => {
    expect(phoneWithCode('+91', '98765 43210')).toBe('+919876543210')
  })
  it('preserves a fully qualified international number', () => {
    expect(phoneWithCode('+91', '+44 7700 900123')).toBe('+447700900123')
  })
  it('splits a saved number for editing', () => {
    expect(splitPhone('+971501234567')).toEqual({ code: '+971', national: '501234567' })
  })
})
