import { useEffect, useRef } from 'react'
import { ArrowRight, Check, Hotel, Plane, TrainFront } from 'lucide-react'
import type { Approval, Itinerary } from './api'
import { money, timestamp } from './api'

export function ItineraryCard({ option, recommended, onPreview, disabled }: {
  option: Itinerary; recommended: boolean; onPreview: (option: Itinerary) => void; disabled: boolean;
}) {
  return <article className={`itinerary-card ${recommended ? 'recommended' : ''}`}>
    <div className={`card-landscape ${option.style}`}>
      <div className="landscape-sun" />
      <div className="landscape-building building-one" /><div className="landscape-building building-two" /><div className="landscape-building building-three" />
      <span className="style-chip">{option.style}</span>
      {recommended && <span className="recommend-chip"><Check size={12} /> Our pick for you</span>}
    </div>
    <div className="itinerary-content">
      <div className="card-heading"><h3>{option.title}</h3><span>{money(option.total_price)}<small>trip total · sample EUR</small></span></div>
      <p>{option.summary}</p>
      <div className="segment-list">{option.segments.map(segment => <div key={`${segment.origin}-${segment.destination}`}>
        {segment.mode === 'rail' ? <TrainFront size={16} /> : <Plane size={16} />}
        <span>{segment.origin} <ArrowRight size={12} /> {segment.destination}</span>
        <small>{segment.duration}</small>
      </div>)}</div>
      <details className="stay-details"><summary><Hotel size={15} /> {option.stays.reduce((n, stay) => n + stay.nights, 0)} nights · view stays</summary>
        {option.stays.map(stay => <p key={stay.city}>{stay.hotel} · {stay.nights} nights · {money(stay.nightly_rate)}/night</p>)}
      </details>
      <button className="outline-button full-width" disabled={disabled || !option.within_budget} onClick={() => onPreview(option)}>
        {option.within_budget ? 'Preview & save draft' : 'Above budget — adjust your plan'} <ArrowRight size={15} />
      </button>
    </div>
  </article>
}

export function ApprovalDialog({ approval, busy, onDecision, onClose }: {
  approval: Approval; busy: boolean; onDecision: (decision: 'approve' | 'reject') => void; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return <dialog ref={ref} className="approval-dialog" aria-labelledby="approval-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose() }}>
    <span className="eyebrow">YOU STAY IN CONTROL</span>
    <h2 id="approval-title">Save this itinerary as a draft?</h2>
    <p>{approval.explanation}</p>
    <div className="approval-summary"><strong>{approval.option.title}</strong><strong>{money(approval.option.total_price)}</strong></div>
    <p className="muted">Approval is bound to this option and your identity.<br />Expires {timestamp(approval.expires_at)}.</p>
    <div className="dialog-actions">
      <button className="outline-button" disabled={busy} onClick={() => onDecision('reject')}>Reject</button>
      <button className="primary-button" disabled={busy} onClick={() => onDecision('approve')}>{busy ? 'Recording decision…' : 'Confirm & save draft'}</button>
    </div>
  </dialog>
}
