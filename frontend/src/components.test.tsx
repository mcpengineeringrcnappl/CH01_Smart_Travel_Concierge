import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Approval, Itinerary } from './api'
import { ApprovalDialog, ItineraryCard } from './components'

const option: Itinerary = {
  id: 'balanced', title: 'A balanced escape', style: 'balanced', total_price: 900,
  currency: 'EUR', within_budget: true, summary: 'A synthetic itinerary.',
  segments: [{ origin: 'Lisbon', destination: 'Porto', mode: 'rail', duration: '3 hours', price: 45, provider: 'mock-rail' }],
  stays: [{ city: 'Porto', hotel: 'Sample hotel', nights: 2, nightly_rate: 100 }],
}
const approval: Approval = {
  id: 'approval-1', option, status: 'pending', expires_at: '2030-01-01T12:00:00Z',
  explanation: 'Saves a local draft only. No booking or payment.',
}

describe('itinerary and independent approval', () => {
  it('shows sample pricing and passes the exact option for preview', async () => {
    const preview = vi.fn()
    render(<ItineraryCard option={option} recommended onPreview={preview} disabled={false} />)
    expect(screen.getByText('trip total · sample EUR')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Preview & save draft/ }))
    expect(preview).toHaveBeenCalledWith(option)
  })

  it('prevents above-budget drafts', async () => {
    const preview = vi.fn()
    render(<ItineraryCard option={{ ...option, within_budget: false }} recommended={false} onPreview={preview} disabled={false} />)
    const button = screen.getByRole('button', { name: /Above budget/ })
    expect(button).toBeDisabled()
    await userEvent.click(button)
    expect(preview).not.toHaveBeenCalled()
  })

  it('requires an explicit confirmation and discloses no bookings', async () => {
    const decide = vi.fn()
    render(<ApprovalDialog approval={approval} busy={false} onDecision={decide} onClose={vi.fn()} />)
    expect(screen.getByRole('dialog')).toBeVisible()
    expect(screen.getByText(/No booking or payment/)).toBeInTheDocument()
    expect(decide).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Confirm & save draft' }))
    expect(decide).toHaveBeenCalledWith('approve')
  })

  it('supports rejection and locks both decisions while pending', async () => {
    const decide = vi.fn()
    const view = render(<ApprovalDialog approval={approval} busy={false} onDecision={decide} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Reject' }))
    expect(decide).toHaveBeenCalledWith('reject')
    view.rerender(<ApprovalDialog approval={approval} busy onDecision={decide} onClose={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Reject' })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Recording decision/ })).toBeDisabled()
  })
})
