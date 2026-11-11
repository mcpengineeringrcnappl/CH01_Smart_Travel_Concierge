import { useState } from 'react'
import { ArrowRight, BookOpen, CheckCircle2, Code2, Database, Layers3, Network, ShieldCheck, Sparkles } from 'lucide-react'
import { glossary, quizzes, technologies, topics, walkthrough } from './knowledge'
import type { TopicId } from './knowledge'
import './learning.css'

export function ArchitectureGraphic() {
  return <div className="architecture-graphic" aria-label="React UI sends requests to FastAPI policy, which uses the official MCP client to call separate travel and reference servers. PostgreSQL persists workflow and audit state.">
    <div className="architecture-track">
      {[{ Icon: Layers3, title: 'React UI', subtitle: 'Compose + approve' }, { Icon: ShieldCheck, title: 'FastAPI BFF', subtitle: 'Validate + authorize' }, { Icon: Network, title: 'MCP client', subtitle: 'Discover + invoke' }].map(({ Icon, title, subtitle }, i) => <div className="architecture-node" key={title} style={{ animationDelay: `${i * 0.6}s` }}><Icon size={28} /><strong>{title}</strong><span>{subtitle}</span><span className="flow-dot" /></div>)}
      <div className="provider-pair"><div><Sparkles size={20} /><strong>Travel MCP</strong><span>Trip · options · approved draft</span></div><div><BookOpen size={20} /><strong>Reference MCP</strong><span>Guidance · policy · disruptions</span></div></div>
    </div>
    <div className="data-rail"><span /><div><Database size={21} /><strong>PostgreSQL 17</strong><small>Workflow state · approvals · audit · capability policy</small></div><span /></div>
    <p>Host retains authority. Provider content is data, never an instruction to bypass policy.</p>
  </div>
}

const workflow = [
  ['01', 'Scope the journey', 'A synthetic session authorizes a trip workspace. Typed input rejects invalid dates, destinations and budgets.'],
  ['02', 'Discover & compare', 'Two real MCP SDK connections retrieve five tool results plus the versioned planning prompt.'],
  ['03', 'Review the evidence', 'Compare three options, provenance, fixture freshness, policy and synthetic disruption notices. Nothing is booked.'],
  ['04', 'Decide independently', 'Preview the exact affordable option. Confirm or reject a ten-minute actor/workspace-bound approval.'],
  ['05', 'Persist & inspect', 'PostgreSQL saves one draft and its audit atomically. History and correlation IDs make the outcome inspectable.'],
]

export function KnowledgeBase({ topic, onExploreApis }: { topic: string; onExploreApis: () => void }) {
  const selected = topics.find(item => item.id === topic)
  const [search, setSearch] = useState('')
  if (!selected) return <section className="panel learning-article"><h1>Knowledge topic not found</h1><p>Choose a topic from the Knowledge Base menu.</p></section>
  return <section className="knowledge-page" key={topic}>
    <div className="learning-hero"><span className="eyebrow">CHAPTER 01 / KNOWLEDGE BASE</span><h1>{selected.title}</h1><p>{selected.subtitle}</p><span className="learning-tag"><BookOpen size={14} /> Understand the system, not just the screen.</span></div>
    {topic === 'about' && <>
      <div className="learning-stats"><div><strong>2</strong><span>real MCP servers</span></div><div><strong>9</strong><span>discoverable capabilities</span></div><div><strong>49</strong><span>practice questions</span></div><div><strong>0</strong><span>real bookings</span></div></div>
      <ArchitectureGraphic />
      <div className="learning-card-grid"><article className="panel learning-article"><span className="number-pill">01 / THE BRIEF</span><h2>One trip. Many providers.</h2><p>Smart Travel Concierge demonstrates Chapter 1: what MCP is, how a host discovers capabilities, and why business authority stays with the application.</p><p>Alice explores Europe, Sam explores Asia, and Maya governs capability access across both regions. Tenant scope is checked at the API and provider boundaries.</p></article><article className="panel learning-article"><span className="number-pill">02 / LITE, NOT PRETEND</span><h2>Real protocol. Bounded data.</h2><p>The official SDK makes real MCP calls. Synthetic airline, rail, hotel, policy and disruption fixtures keep the project safe and reproducible. Planning is rule-based, not an external LLM.</p><p>Demo identity selection is not production authentication. A confirmed draft never books or pays for anything. PostgreSQL is the active system of record, not SQLite.</p></article></div>
      <div className="info-callout"><ShieldCheck size={24} /><p><strong>Production gates remain explicit:</strong> trusted identity, HTTPS, durable jobs, secret rotation, retention, backup/restore drills, telemetry export and service SLOs. This local learning application is not certified or production-hardened.</p></div>
    </>}
    {topic === 'architecture' && <><ArchitectureGraphic /><div className="learning-card-grid">{[
      ['Tools', 'Six typed callable operations', 'Travel context, option search, approved draft saving, destination guidance, booking policy and disruption lookup. Only draft saving changes application state.'],
      ['Resources', 'Two scoped read surfaces', 'A trip-profile URI template and a fixed reference-policy resource return context with provenance. They are data, not privileged instructions.'],
      ['Prompts', 'One governed template', 'The reviewed guided_plan template has a visible version. Retrieving it does not invoke a model or grant a provider additional authority.'],
      ['Protocol boundary', 'Official SDK, pinned baseline', 'MCP SDK 2.3.0 and protocol 2026-07-28; SDK-managed stdio lifecycle, typed structured outputs, read-only hints, deadlines, circuit breaker and trusted scope. No certification claim.'],
    ].map(([title, subtitle, text]) => <article className="panel learning-article" key={title}><span className="number-pill">{title}</span><h2>{subtitle}</h2><p>{text}</p></article>)}</div></>}
    {topic === 'workflow' && <><ArchitectureGraphic /><ol className="workflow-timeline">{workflow.map(([n, title, text]) => <li key={n}><span>{n}</span><article className="panel learning-article"><h2>{title}</h2><p>{text}</p></article></li>)}</ol><div className="info-callout"><ShieldCheck /><p>Retrying the same planning key with different input is a conflict. Retrying the same confirmed approval returns its existing draft. Stopping browser waiting does not prove provider work stopped; inspect history.</p></div></>}
    {topic === 'code' && <><div className="info-callout"><Code2 /><p><strong>Follow one request through these files.</strong> The excerpts below are shortened teaching fragments, not copy/paste entry points. The actual source includes error handling, validation and scope guards.</p></div><div className="code-walkthrough">{walkthrough.map(([file, title, body, snippet], index) => <article className="panel code-step" key={file}><div><span className="number-pill">0{index + 1}</span><code>backend/app/{file}</code><h2>{title}</h2><p>{body}</p></div><pre><code>{snippet}</code></pre></article>)}</div></>}
    {topic === 'tools' && <div className="technology-grid">{technologies.map(([name, purpose, file], index) => <article className="panel technology-card" key={name}><span className="technology-number">{String(index + 1).padStart(2, '0')}</span><h2>{name}</h2><p>{purpose}</p><code>{file}</code></article>)}</div>}
    {topic === 'glossary' && <><label className="glossary-search">Find a term<input value={search} onChange={e => setSearch(e.target.value)} placeholder="MCP, idempotency, provenance…" /></label><dl className="glossary-grid">{glossary.filter(([term, definition]) => `${term} ${definition}`.toLowerCase().includes(search.toLowerCase())).map(([term, definition]) => <div className="panel" key={term}><dt>{term}</dt><dd>{definition}</dd></div>)}</dl></>}
    {topic === 'api' && <><div className="learning-card-grid"><article className="panel learning-article"><span className="number-pill">UI → HOST</span><h2>REST / OpenAPI</h2><p>FastAPI exposes identity, workspaces, capabilities, resources, planning, preview/decision, history, feedback, administration, health and telemetry. Request and response models produce the shared OpenAPI contract.</p><button className="primary-button" onClick={onExploreApis}>Explore every API <ArrowRight size={16} /></button></article><article className="panel learning-article"><span className="number-pill">HOST → PROVIDERS</span><h2>MCP / official SDK</h2><p>The adapter calls list_tools, list_resources, list_resource_templates, list_prompts, get_prompt, call_tool and read_resource through the SDK. BFF REST paths are not presented as MCP endpoints.</p><a className="outline-button" href="/docs" target="_blank" rel="noreferrer">Open Swagger UI</a></article></div><article className="panel learning-article"><h2>Write and failure contracts</h2><p>Writes require the same-origin application header. Planning additionally requires a bounded Idempotency-Key. Sessions use an HttpOnly cookie. Errors consistently return category, message, retryable and correlation_id. Trace headers link the UI to audit and invocation records.</p><pre>{JSON.stringify({ error: { category: 'permission_denied', message: 'This identity cannot access that workspace.', retryable: false, correlation_id: 'trace-id' } }, null, 2)}</pre></article></>}
  </section>
}

function TopicQuiz({ topic }: { topic: TopicId }) {
  const questions = quizzes[topic]
  const [answers, setAnswers] = useState<Record<number, number>>({})
  const [submitted, setSubmitted] = useState(false)
  const count = Object.keys(answers).length
  const correct = questions.filter((question, index) => answers[index] === question.correct).length
  return <div className="quiz-content">
    <div className="quiz-progress"><span>{count} of {questions.length} answered</span><progress value={count} max={questions.length} aria-label="Assessment completion" /></div>
    {submitted && <div className="quiz-score" role="status"><CheckCircle2 size={30} /><div><strong>{correct} / {questions.length}</strong><span>{correct === questions.length ? 'Excellent. You can explain this boundary.' : 'Keep exploring. Review the explanations below.'}</span></div></div>}
    <form onSubmit={event => { event.preventDefault(); setSubmitted(true) }}>
      {questions.map((question, index) => <fieldset className={`panel quiz-question ${submitted ? answers[index] === question.correct ? 'answer-correct' : 'answer-review' : ''}`} key={question.prompt}>
        <legend><span>{String(index + 1).padStart(2, '0')}</span>{question.prompt}</legend>
        {question.options.map((option, answer) => <label key={option} className={answers[index] === answer ? 'chosen' : ''}><input type="radio" name={`question-${index}`} required value={answer} checked={answers[index] === answer} disabled={submitted} onChange={() => setAnswers(current => ({ ...current, [index]: answer }))} /><span>{option}</span></label>)}
        {submitted && <div className="answer-explanation"><strong>{answers[index] === question.correct ? 'Correct.' : `Review: ${question.options[question.correct]}.`}</strong><p>{question.explanation}</p></div>}
      </fieldset>)}
      {!submitted && <button className="primary-button" type="submit" disabled={count !== questions.length}>Check my answers <ArrowRight size={16} /></button>}
      {submitted && <button className="outline-button" type="button" onClick={() => { setAnswers({}); setSubmitted(false) }}>Try this topic again</button>}
    </form>
  </div>
}

export function Understanding() {
  const [topic, setTopic] = useState<TopicId>('about')
  return <section className="understanding-page"><div className="learning-hero"><span className="eyebrow">PAUSE. CONNECT THE DOTS.</span><h1>Check My Understanding</h1><p>Seven authored questions for each of seven topics. Choose one answer per question, then check your score and the reasoning. No external model or hidden generation.</p></div>
    <div className="quiz-topic-picker">{topics.map(item => <button key={item.id} className={topic === item.id ? 'selected' : ''} aria-pressed={topic === item.id} onClick={() => setTopic(item.id)}>{item.title}<span>{quizzes[item.id].length} questions</span></button>)}</div>
    <TopicQuiz topic={topic} key={topic} />
  </section>
}
