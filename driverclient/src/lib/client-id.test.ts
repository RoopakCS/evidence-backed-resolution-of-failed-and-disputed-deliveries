import { afterEach, describe, expect, it, vi } from 'vitest'
import { createClientId } from './client-id'

afterEach(() => vi.unstubAllGlobals())
describe('delivery identifiers across browser contexts', () => {
  it('uses native UUID generation when supported', () => {
    const native = vi.fn(() => 'native-identifier')
    vi.stubGlobal('crypto', { randomUUID: native })
    expect(createClientId()).toBe('native-identifier')
    expect(native).toHaveBeenCalledOnce()
  })
  it('uses secure random bytes when HTTP LAN access has no randomUUID', () => {
    const getRandomValues = vi.fn((bytes: Uint8Array) => { bytes.fill(255); return bytes })
    vi.stubGlobal('crypto', { getRandomValues })
    expect(createClientId()).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff')
    expect(getRandomValues).toHaveBeenCalledOnce()
  })
  it('reports unavailable cryptographic randomness without using Math.random', () => {
    vi.stubGlobal('crypto', undefined)
    expect(() => createClientId()).toThrow('secure delivery identifiers')
  })
})
