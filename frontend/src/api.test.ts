import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError } from './api'

afterEach(() => vi.unstubAllGlobals())
describe('API boundary', () => {
  it('sends same-origin credentials and the write guard', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'saved' })))
    vi.stubGlobal('fetch', fetch)
    expect(await api('/test', { method: 'POST' })).toEqual({ status: 'saved' })
    expect(fetch).toHaveBeenCalledWith('/api/v1/test', expect.objectContaining({
      credentials: 'same-origin', headers: expect.objectContaining({ 'X-Requested-With': 'wayfarer' }),
    }))
  })
  it('preserves categorized provider errors', async () => {
    const detail = { category: 'permission_denied', message: 'Forbidden', retryable: false, correlation_id: 'trace-1' }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: detail }), { status: 403 })))
    await expect(api('/history')).rejects.toMatchObject({ status: 403, detail })
  })
  it('reports network failure and preserves cancellation separately', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Offline')))
    await expect(api('/history')).rejects.toBeInstanceOf(ApiError)
    const abort = new DOMException('Cancelled', 'AbortError')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(abort))
    await expect(api('/history')).rejects.toBe(abort)
  })
})
