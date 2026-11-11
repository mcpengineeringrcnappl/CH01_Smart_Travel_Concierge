import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Braces, GraduationCap, LibraryBig } from 'lucide-react'
import { ArrowRight, AlertTriangle, BookOpen, Check, CheckCircle2, Compass, Database, History as HistoryIcon, Layers3, LogOut, MapPin, Plane, Settings2, ShieldCheck, Sparkles, Terminal, ThumbsUp, Users, X } from 'lucide-react'
import { ApiError, api, errorDetail, money, timestamp } from './api'
import type { Approval, Capability, ErrorDetail, History, Itinerary, RequestRecord, User, Workspace } from './api'
import { ApprovalDialog, ItineraryCard } from './components'
import ApiExplorer from './ApiExplorer'
import { KnowledgeBase, Understanding } from './KnowledgeBase'
import { topics } from './knowledge'
import './App.css'

type Tab = 'plan' | 'capabilities' | 'history' | 'admin' | 'knowledge' | 'api' | 'quiz'
const tabs = [{ id: 'plan' as const, label: 'Trip planner', icon: Compass }, { id: 'capabilities' as const, label: 'Capabilities', icon: Layers3 }, { id: 'history' as const, label: 'History & audit', icon: HistoryIcon }, { id: 'api' as const, label: 'API Explorer', icon: Braces }, { id: 'knowledge' as const, label: 'Knowledge Base', icon: LibraryBig }, { id: 'admin' as const, label: 'Administration', icon: Settings2 }, { id: 'quiz' as const, label: 'Check My Understanding', icon: GraduationCap }]
const identities: User[] = [
  { id: 'alice', name: 'Alice Morgan', role: 'traveler', workspaces: ['europe'] },
  { id: 'sam', name: 'Sam Chen', role: 'traveler', workspaces: ['asia'] },
  { id: 'maya', name: 'Maya Patel', role: 'admin', workspaces: ['europe', 'asia'] },
]
function futureDate(offset: number) {
  const day = new Date()
  day.setDate(day.getDate() + offset)
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
}
const emptyHistory: History = { requests: [], audit: [], drafts: [] }

function App() {
  const [user, setUser] = useState<User | null>(null)
  const [booting, setBooting] = useState(true)
  const [identity, setIdentity] = useState('alice')
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const [workspaceId, setWorkspaceId] = useState('')
  const navigate = useNavigate()
  const location = useLocation()
  const tab = tabs.find(item => item.id === location.pathname.split('/')[1])?.id ?? (location.pathname === '/' ? 'plan' : 'not-found')
  const topic = location.pathname.split('/')[2] || 'about'
  const setTab = useCallback((next: Tab) => navigate(`/${next}`), [navigate])
  const [capabilities, setCapabilities] = useState<Capability[]>([])
  const [history, setHistory] = useState<History>(emptyHistory)
  const [record, setRecord] = useState<RequestRecord | null>(null)
  const [approval, setApproval] = useState<Approval | null>(null)
  const [error, setError] = useState<ErrorDetail | null>(null)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [planning, setPlanning] = useState(false)
  const [loadingContext, setLoadingContext] = useState(false)
  const [start, setStart] = useState(futureDate(14))
  const [end, setEnd] = useState(futureDate(19))
  const [budget, setBudget] = useState(1800)
  const [travelers, setTravelers] = useState(1)
  const [preference, setPreference] = useState('balanced')
  const [question, setQuestion] = useState('A relaxed multi-city escape with characterful stays and time to explore.')
  const [resource, setResource] = useState<unknown>(null)
  const [feedback, setFeedback] = useState('incorrect')
  const [reason, setReason] = useState('')
  const planningController = useRef<AbortController | null>(null)
  const workspace = workspaces.find(w => w.id === workspaceId)
  const result = record?.result

  const resetContext = useCallback(() => {
    setRecord(null); setApproval(null); setResource(null); setNotice(''); setError(null)
    setCapabilities([]); setHistory(emptyHistory); setLoadingContext(true)
  }, [])

  const loadIdentity = useCallback(async (identityUser: User, signal?: AbortSignal) => {
    const response = await api<{ workspaces: Workspace[] }>('/workspaces', { signal })
    if (signal?.aborted) return
    resetContext()
    setUser(identityUser)
    setWorkspaces(response.workspaces)
    setWorkspaceId(response.workspaces[0].id)
  }, [resetContext])

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    api<User>('/session', { signal: controller.signal }).then(async response => { if (active) await loadIdentity(response, controller.signal) }).catch(failure => {
      if (active && !(failure instanceof ApiError && failure.status === 401)) setError(errorDetail(failure))
    }).finally(() => { if (active) setBooting(false) })
    return () => { active = false; controller.abort() }
  }, [loadIdentity])

  useEffect(() => {
    if (!user || !workspaceId) return
    const controller = new AbortController()
    Promise.all([
      api<{ capabilities: Capability[] }>(`${user.role === 'admin' ? '/admin' : ''}/capabilities?workspace_id=${workspaceId}`, { signal: controller.signal }),
      api<History>(`/history?workspace_id=${workspaceId}`, { signal: controller.signal }),
    ]).then(([catalogue, previous]) => {
      setCapabilities(catalogue.capabilities); setHistory(previous)
    }).catch(failure => {
      if (!(failure instanceof DOMException && failure.name === 'AbortError')) setError(errorDetail(failure))
    }).finally(() => { if (!controller.signal.aborted) setLoadingContext(false) })
    return () => controller.abort()
  }, [user, workspaceId])

  async function refreshHistory() {
    setHistory(await api<History>(`/history?workspace_id=${workspaceId}`))
  }

  async function checkService() {
    setBusy(true); setError(null)
    try {
      await api('/health')
      if (user) {
        const catalogue = await api<{ capabilities: Capability[] }>(`${user.role === 'admin' ? '/admin' : ''}/capabilities?workspace_id=${workspaceId}`)
        setCapabilities(catalogue.capabilities)
        await refreshHistory()
      }
      setNotice('Service is reachable. History refreshed; no write was retried.')
    } catch (failure) { setError(errorDetail(failure)) }
    finally { setBusy(false) }
  }

  async function login() {
    setBusy(true); setError(null)
    try { await loadIdentity(await api<User>('/session', { method: 'POST', body: JSON.stringify({ identity }) })) }
    catch (failure) { setError(errorDetail(failure)) }
    finally { setBusy(false) }
  }

  async function logout() {
    setBusy(true)
    try {
      await api('/session', { method: 'DELETE' })
      setUser(null); setWorkspaces([]); setWorkspaceId(''); setRecord(null); setError(null)
    } catch (failure) { setError(errorDetail(failure)) }
    finally { setBusy(false) }
  }

  async function generate() {
    if (!workspace) return
    setBusy(true); setPlanning(true); setError(null); setNotice(''); setRecord(null)
    const controller = new AbortController()
    planningController.current = controller
    try {
      const response = await api<RequestRecord>('/requests', {
        method: 'POST', signal: controller.signal, headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({ workspace_id: workspace.id, trip_id: workspace.trip_id, cities: workspace.cities,
          start_date: start, end_date: end, budget, travelers, preference, question }),
      })
      setRecord(response)
      setRecord(await api<RequestRecord>(`/requests/${response.id}?workspace_id=${workspaceId}`, { signal: controller.signal }))
      if (response.error) setError({ ...response.error, correlation_id: response.correlation_id })
      else setNotice('Your options are ready. Every result below comes from a scoped MCP provider call.')
      await refreshHistory()
    } catch (failure) {
      if (failure instanceof DOMException && failure.name === 'AbortError') {
        setNotice('Stopped waiting. Provider work may still finish; inspect history before retrying.')
      } else setError(errorDetail(failure))
    } finally { setBusy(false); setPlanning(false); planningController.current = null }
  }

  async function preview(option: Itinerary) {
    if (!record) return
    setBusy(true); setError(null)
    try {
      setApproval(await api<Approval>(`/requests/${record.id}/preview`, {
        method: 'POST', body: JSON.stringify({ workspace_id: workspaceId, option_id: option.id }),
      }))
    } catch (failure) { setError(errorDetail(failure)) }
    finally { setBusy(false) }
  }

  async function decide(decision: 'approve' | 'reject') {
    if (!approval) return
    setBusy(true); setError(null)
    try {
      const saved = await api<{ status: string; draft_id?: string }>(`/approvals/${approval.id}/decision`, { method: 'POST', body: JSON.stringify({ decision }) })
      setApproval(null)
      setNotice(decision === 'approve' ? `Draft saved: ${saved.draft_id}. No booking or payment was made.` : 'Draft rejected. No itinerary was saved.')
      await refreshHistory()
    } catch (failure) { setError(errorDetail(failure)) }
    finally { setBusy(false) }
  }

  async function loadRequest(id: string) {
    setBusy(true); setError(null)
    try {
      const response = await api<RequestRecord>(`/requests/${id}?workspace_id=${workspaceId}`)
      setRecord(response); setTab('plan')
      if (response.error) setError({ ...response.error, correlation_id: response.correlation_id })
      else if (response.status === 'processing') setNotice('This request is still processing. Refresh history before trying again.')
      else setNotice('Loaded from your permitted request history.')
    } catch (failure) { setError(errorDetail(failure)) }
    finally { setBusy(false) }
  }

  async function readResource(capability: Capability) {
    setBusy(true); setError(null)
    try { setResource(await api(`/resources/${capability.name}?workspace_id=${workspaceId}`)) }
    catch (failure) { setError(errorDetail(failure)) }
    finally { setBusy(false) }
  }

  async function toggleCapability(capability: Capability) {
    setBusy(true); setError(null)
    try {
      await api(`/admin/capabilities/${capability.name}`, { method: 'PATCH', body: JSON.stringify({ workspace_id: workspaceId, enabled: !capability.enabled }) })
      const catalogue = await api<{ capabilities: Capability[] }>(`/admin/capabilities?workspace_id=${workspaceId}`)
      setCapabilities(catalogue.capabilities)
      setNotice(`Workspace policy updated: ${capability.name} ${capability.enabled ? 'disabled' : 'enabled'}.`)
      await refreshHistory()
    } catch (failure) { setError(errorDetail(failure)) }
    finally { setBusy(false) }
  }

  async function sendFeedback(rating: string) {
    if (!record) return
    setBusy(true); setError(null)
    try {
      await api(`/requests/${record.id}/feedback`, { method: 'POST', body: JSON.stringify({ workspace_id: workspaceId, rating, reason: rating === 'helpful' ? '' : reason }) })
      setNotice('Thank you. Your feedback was recorded for evaluation.'); setReason('')
    } catch (failure) { setError(errorDetail(failure)) }
    finally { setBusy(false) }
  }

  const errorPanel = error && <div className="error-panel" role="alert"><AlertTriangle size={19} /><div>
    <strong>{error.message}</strong><p>{error.category} · {error.retryable ? 'Safe to retry after checking history' : 'Review before retrying'} · trace {error.correlation_id}</p>
    {error.retryable && <button className="text-button" disabled={busy} onClick={() => void checkService()}>Check service / history</button>}
  </div><button className="icon-button" aria-label="Dismiss error" onClick={() => setError(null)}><X size={16} /></button></div>

  if (booting) return <main className="login-shell"><div className="brand"><Compass /> wayfarer<span>mcp</span></div><p role="status">Connecting to your local workspace…</p></main>
  if (!user) return <main className="login-shell">
    <div className="brand"><Compass /> wayfarer<span>mcp</span></div>
    <div className="login-card">
      <span className="eyebrow">CHAPTER 01 · SMART TRAVEL CONCIERGE</span>
      <h1>Great journeys<br />start with a little <em>curiosity.</em></h1>
      <p>Explore a complete travel workflow with Python, React and real MCP provider calls. Choose a synthetic identity to begin.</p>
      <fieldset className="identity-picker"><legend>Demo identity</legend>{identities.map(person => <label key={person.id} className={identity === person.id ? 'selected' : ''}>
        <input type="radio" name="identity" value={person.id} checked={identity === person.id} onChange={() => setIdentity(person.id)} />
        <span className="avatar">{person.name.split(' ').map(n => n[0]).join('')}</span>
        <span><strong>{person.name}</strong><small>{person.role} · {person.workspaces.map(w => w === 'europe' ? 'Europe' : 'Asia').join(' + ')}</small></span>
      </label>)}</fieldset>
      {errorPanel}
      <button className="primary-button full-width" disabled={busy} onClick={login}>{busy ? 'Opening workspace…' : 'Explore the demo'}<ArrowRight size={18} /></button>
      <p className="login-disclaimer"><ShieldCheck size={14} /> Local demo login only. Synthetic data. No real bookings.</p>
    </div>
  </main>

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><Compass /> wayfarer<span>mcp</span></div>
      <div className="workspace-label">YOUR WORKSPACE</div>
      <div className="workspace-tile"><span className="workspace-icon"><Plane size={19} /></span><div><strong>Travel & hospitality</strong><small>Chapter 01 project</small></div></div>
      <nav aria-label="Main navigation">{tabs.filter(item => item.id !== 'quiz' && (item.id !== 'admin' || user.role === 'admin')).map(item => <button key={item.id} className={tab === item.id ? 'active' : ''} aria-current={tab === item.id ? 'page' : undefined} onClick={() => { setTab(item.id); setResource(null) }}><item.icon size={19} />{item.label}{item.id === 'capabilities' && <span>{capabilities.filter(c => c.enabled).length}</span>}</button>)}</nav>
      {tab === 'knowledge' && <nav aria-label="Knowledge Base topics" className="knowledge-subnav">{topics.map(item => <button key={item.id} className={topic === item.id ? 'active' : ''} aria-current={topic === item.id ? 'page' : undefined} onClick={() => navigate(`/knowledge/${item.id}`)}>{item.title}</button>)}</nav>}
      <div className="sidebar-note"><ShieldCheck size={21} /><strong>Designed for trust.</strong><p>Scoped capabilities, visible sources and a human in control.</p><span>Python + React + MCP</span></div>
      <nav aria-label="Assessment" className="assessment-nav"><button className={tab === 'quiz' ? 'active' : ''} aria-current={tab === 'quiz' ? 'page' : undefined} onClick={() => setTab('quiz')}><GraduationCap size={19} />Check My Understanding</button></nav>
      <button className="profile-button" disabled={busy} onClick={logout}><span className="avatar">{user.name.split(' ').map(n => n[0]).join('')}</span><span><strong>{user.name}</strong><small>{user.role} · synthetic identity</small></span><LogOut size={17} /></button>
    </aside>

    <main className="main-content">
      <header className="topbar"><div><span className="breadcrumb">Workspace /</span> {tabs.find(t => t.id === tab)?.label}</div>
        <div className="topbar-controls"><span className="demo-badge"><span /> Synthetic demo</span>
          <label className="context-selector"><MapPin size={15} /><select aria-label="Authorized workspace" value={workspaceId} disabled={busy} onChange={event => { resetContext(); setWorkspaceId(event.target.value) }}>{workspaces.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
          <button className="icon-button" aria-label="Sign out" disabled={busy} onClick={() => void logout()}><LogOut size={17} /></button>
        </div>
      </header>
      <div className="page-content">
        {errorPanel}
        {notice && <div className="notice-panel" role="status"><CheckCircle2 size={18} />{notice}</div>}
        {loadingContext && <div className="loading-panel" role="status"><span className="spinner" /> Discovering approved MCP capabilities…</div>}
        {tab === 'knowledge' && <KnowledgeBase key={topic} topic={topic} onExploreApis={() => setTab('api')} />}
        {tab === 'quiz' && <Understanding />}
        {tab === 'api' && <ApiExplorer workspaceId={workspaceId} />}
        {tab === 'not-found' && <section className="panel learning-article"><h1>Page not found</h1><button className="primary-button" onClick={() => setTab('plan')}>Back to Trip planner</button></section>}
        {tab === 'admin' && user.role !== 'admin' && <div role="alert" className="error-panel">Administration requires the administrator identity.</div>}

        {tab === 'plan' && <>
          <section className="page-hero"><div><span className="eyebrow">LESS PLANNING. MORE POSSIBILITY.</span><h1>Your next chapter,<br /><em>beautifully planned.</em></h1><p>Connect the dots between places you love.<br />We’ll bring the options. You choose the adventure.</p></div>
            <div className="hero-art" aria-hidden="true"><span className="art-orbit" /><Plane className="art-plane" size={52} /><div className="art-ticket"><span>THE WORLD IS OPEN</span><strong>{workspace?.cities[0]} <ArrowRight size={20} /> {workspace?.cities.at(-1)}</strong><small>One journey. A few wonderful detours.</small><div className="ticket-dashes" /></div><span className="art-dot dot-one" /><span className="art-dot dot-two" /></div>
          </section>

          <section className="planner-grid">
            <form className="planner-panel panel" onSubmit={event => { event.preventDefault(); void generate() }}>
              <div className="section-title"><div className="section-icon"><Compass size={20} /></div><div><h2>Make it your kind of trip</h2><p>A few details. A world of possibilities.</p></div></div>
              <label>Your route</label><div className="route-pills">{workspace?.cities.map((city, i) => <span key={city}>{i > 0 && <ArrowRight size={12} />}<MapPin size={13} />{city}</span>)}</div>
              <small className="field-note">Route is scoped to your selected trip profile.</small>
              <div className="form-row"><label>Departure<input type="date" required value={start} min={futureDate(0)} onChange={e => setStart(e.target.value)} /></label><label>Return<input type="date" required value={end} min={start} onChange={e => setEnd(e.target.value)} /></label></div>
              <div className="form-row"><label>Budget · sample EUR<input type="number" required min="100" max="20000" value={budget} onChange={e => setBudget(Number(e.target.value))} /></label><label>Travelers<select value={travelers} onChange={e => setTravelers(Number(e.target.value))}>{[1, 2, 3, 4].map(n => <option value={n} key={n}>{n} {n === 1 ? 'traveler' : 'travelers'}</option>)}</select></label></div>
              <label>Travel style<select value={preference} onChange={e => setPreference(e.target.value)}><option value="balanced">A little of everything</option><option value="budget">Thoughtful & budget-friendly</option><option value="comfort">Comfort comes first</option></select></label>
              <label>What would make this trip special?<textarea rows={3} maxLength={500} value={question} onChange={e => setQuestion(e.target.value)} /></label>
              <button type="submit" className="primary-button full-width" disabled={busy || loadingContext}>{busy ? <><span className="spinner" /> Consulting your providers…</> : <><Sparkles size={17} /> Generate itinerary <ArrowRight size={16} /></>}</button>
              {planning && <button type="button" className="text-button full-width" onClick={() => planningController.current?.abort()}>Stop waiting</button>}
              <p className="form-footnote"><ShieldCheck size={13} /> Rule-based workflow · template v1.0 · no external model</p>
            </form>
            <div className="journey-preview panel">
              <div className="section-title"><div><span className="eyebrow">YOUR JOURNEY AT A GLANCE</span><h2>{workspace?.cities.length} cities. One great story.</h2></div><span className="soft-badge"><Users size={13} /> {travelers} {travelers === 1 ? 'traveler' : 'travelers'}</span></div>
              <div className="city-journey">{workspace?.cities.map((city, i) => <div className={`city-stop city-${i}`} key={city}><div className="city-illustration"><div className="city-sun" /><div className="tower tower-a" /><div className="tower tower-b" /><div className="tower tower-c" /><div className="city-line" /></div><span className="city-number">0{i + 1}</span><h3>{city}</h3><p>{['Start somewhere lovely', 'Take the scenic detour', 'End on a high note'][i]}</p></div>)}</div>
              <div className="preview-detail"><div><span>Trip budget</span><strong>{money(budget)}</strong></div><div><span>Provider connections</span><strong>2 MCP servers</strong></div><div><span>Booking status</span><strong className="teal-text">Nothing booked</strong></div></div>
              <div className="trust-strip"><ShieldCheck size={18} /><p><strong>You’re always in control.</strong> Browse options freely. Saving a draft requires your explicit confirmation.</p></div>
            </div>
          </section>

          <section className="results-section">
            <div className="section-heading"><div><span className="eyebrow">CURATED, NOT COMPLICATED</span><h2>{result ? 'A few ways to make it yours' : 'Your next adventure is taking shape'}</h2><p>{result ? 'Transparent options, sample pricing and room to choose.' : 'Generate a plan to compare rail, airline and hotel options from real MCP calls.'}</p></div><span className="soft-badge"><Database size={14} /> Synthetic providers</span></div>
            {result ? <>
              <div className="itinerary-grid">{result.itineraries.map(option => <ItineraryCard key={option.id} option={option} recommended={option.id === result.recommended_id} onPreview={option => void preview(option)} disabled={busy} />)}</div>
              {result.disruptions.map(notice => <div className="warning-panel" key={notice.city}><AlertTriangle size={18} /><div><strong>{notice.title} · {notice.city}</strong><p>{notice.detail}</p></div></div>)}
              <div className="detail-grid"><section className="panel destination-panel"><h2><BookOpen size={18} /> Local context</h2>{result.destinations.map(destination => <div key={destination.city}><strong>{destination.city} · {destination.country}</strong><span>{destination.highlight}</span><p>{destination.advice}</p></div>)}</section><section className="panel policy-panel"><h2><ShieldCheck size={18} /> Before you go</h2><strong>Booking & payment</strong><p>{result.policy.booking}</p><strong>Cancellation</strong><p>{result.policy.cancellation}</p><strong>Baggage</strong><p>{result.policy.baggage}</p></section></div>
              <section className="panel evidence-panel"><div className="section-title"><h2>Every option has a source</h2><span className="soft-badge">MCP {result.protocol_version}</span></div><div className="source-grid">{result.sources.map(source => <div key={source.uri}><Check size={14} /><strong>{source.label}</strong><small>Fixture snapshot · {timestamp(source.updated_at)}</small><code>{source.uri}</code></div>)}</div><p>{result.limitations}</p><details><summary>Request & protocol evidence</summary><code>Request {record?.id}<br />Correlation {record?.correlation_id}<br />Governed template v{result.template_version}</code>{record?.invocations?.map((call, i) => <p key={i}>{call.provider} / {call.method} · {call.protocol} · {call.duration_ms}ms · {call.outcome}</p>)}</details></section>
              <section className="feedback-panel"><div><strong>Was this plan useful?</strong><p>Your feedback helps evaluate these deterministic workflows.</p></div><button className="outline-button" disabled={busy} onClick={() => void sendFeedback('helpful')}><ThumbsUp size={15} /> Helpful</button><form onSubmit={e => { e.preventDefault(); void sendFeedback(feedback) }}><select aria-label="Feedback category" value={feedback} onChange={e => setFeedback(e.target.value)}><option value="incorrect">Incorrect output</option><option value="unsafe">Unsafe output</option></select><input aria-label="Feedback reason" required maxLength={500} placeholder="Tell us why" value={reason} onChange={e => setReason(e.target.value)} /><button className="outline-button" disabled={busy} type="submit">Flag</button></form></section>
            </> : <div className="empty-results"><Compass size={32} /><strong>Bring your curiosity. We’ll connect the providers.</strong><p>No suggestions are fabricated in advance — run the workflow to see your options.</p></div>}
          </section>
        </>}

        {(tab === 'capabilities' || (tab === 'admin' && user.role === 'admin')) && <section className="catalogue-section">
          <div className="section-heading"><div><span className="eyebrow">THE PROTOCOL, MADE VISIBLE</span><h1>{tab === 'admin' ? 'Capability governance' : 'Meet your travel capabilities'}</h1><p>{tab === 'admin' ? 'Enable or disable capabilities in this authorized workspace. Server-side enforcement applies to every invocation.' : 'Discovered from two real MCP servers. Only approved, enabled capabilities are available.'}</p></div><span className="soft-badge">MCP 2026-07-28 · SDK 2.3.0</span></div>
          <div className="architecture-strip"><span>React host UI</span><ArrowRight size={16} /><span>Python BFF / policy</span><ArrowRight size={16} /><span>MCP client</span><ArrowRight size={16} /><span>Travel + reference servers</span></div>
          <div className="capability-grid">{capabilities.filter(c => tab === 'admin' || c.enabled).map(capability => <article className="panel capability-card" key={capability.name}><div className="capability-top"><span className={`primitive ${capability.kind}`}><Terminal size={14} />{capability.kind}</span><span className={capability.enabled ? 'approved-label' : 'disabled-label'}>{capability.enabled ? 'Approved' : 'Disabled'}</span></div><h2>{capability.name.replaceAll('_', ' ')}</h2><p>{capability.description}</p><div className="capability-meta"><span>{capability.provider} provider</span><span>{capability.side_effect ? 'Local write · approval required' : 'Read-only / template'}</span><span>Owner: {capability.owner}</span></div>
            <details><summary>View declared contract</summary><pre>{JSON.stringify(capability.input_schema, null, 2)}</pre>{capability.uri && <code>{capability.uri}</code>}</details>
            {capability.kind === 'resource' && capability.enabled && <button className="outline-button" disabled={busy} onClick={() => void readResource(capability)}>Retrieve resource <ArrowRight size={14} /></button>}
            {tab === 'admin' && <label className="policy-toggle"><input type="checkbox" checked={capability.enabled} disabled={busy} onChange={() => void toggleCapability(capability)} /> Enabled in this workspace</label>}
          </article>)}</div>
          {resource !== null && <section className="panel resource-view"><div className="section-title"><h2>Scoped resource result</h2><button className="icon-button" aria-label="Close resource" onClick={() => setResource(null)}><X size={18} /></button></div><pre>{JSON.stringify(resource, null, 2)}</pre></section>}
        </section>}

        {tab === 'history' && <section className="history-section">
          <div className="section-heading"><div><span className="eyebrow">A CLEAR TRAIL, EVERY TIME</span><h1>Your journey, on record</h1><p>Requests, approved drafts and audit events scoped to your identity and workspace.</p></div><button className="outline-button" disabled={busy} onClick={() => void refreshHistory().catch(failure => setError(errorDetail(failure)))}>Refresh history</button></div>
          <div className="history-stats"><div className="panel"><span>Requests</span><strong>{history.requests.length}</strong></div><div className="panel"><span>Saved drafts</span><strong>{history.drafts.length}</strong></div><div className="panel"><span>Audit events</span><strong>{history.audit.length}</strong></div></div>
          <section className="panel history-table"><h2>Request history</h2>{history.requests.length ? history.requests.map(request => <div className="history-row" key={request.id}><span className={`status ${request.status}`}>{request.status}</span><div><strong>{timestamp(request.created_at)}</strong><code>{request.correlation_id}</code></div><button className="text-button" disabled={busy} onClick={() => void loadRequest(request.id)}>Inspect request <ArrowRight size={15} /></button></div>) : <p>No requests yet. Your first trip starts in the planner.</p>}</section>
          <section className="panel audit-panel"><h2>Security & action audit</h2>{history.audit.map((entry, index) => <div key={index}><span className="audit-dot" /><div><strong>{entry.action.replaceAll('_', ' ')} <span className="soft-badge">{entry.outcome}</span></strong><p>{timestamp(entry.created_at)} · {entry.resource}</p><code>Trace {entry.correlation_id}</code></div></div>)}{history.audit.length === 0 && <p>Audit events appear after an observed request or decision.</p>}</section>
        </section>}
        <footer className="page-footer"><span><span className="connection-dot" /> Real MCP · 2 provider servers · baseline 2026-07-28</span><span>Chapter 01 · Docker Compose · synthetic data only</span></footer>
      </div>
    </main>
    {approval && <ApprovalDialog approval={approval} busy={busy} onDecision={decision => void decide(decision)} onClose={() => setApproval(null)} />}
  </div>
}

export default App
