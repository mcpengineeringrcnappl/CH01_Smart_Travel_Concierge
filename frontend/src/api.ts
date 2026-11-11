export interface User { id: string; name: string; role: 'traveler' | 'admin'; workspaces: string[] }
export interface Workspace { id: string; name: string; trip_id: string; cities: string[] }
export interface Source { provider: string; label: string; uri: string; updated_at: string; synthetic: boolean }
export interface Segment { origin: string; destination: string; mode: 'rail' | 'flight'; duration: string; price: number; provider: string }
export interface Stay { city: string; hotel: string; nights: number; nightly_rate: number }
export interface Itinerary {
  id: string; title: string; style: 'budget' | 'balanced' | 'comfort'; total_price: number;
  currency: 'EUR'; within_budget: boolean; segments: Segment[]; stays: Stay[]; summary: string;
}
export interface PlanResult {
  itineraries: Itinerary[];
  destinations: { city: string; country: string; highlight: string; advice: string }[];
  disruptions: { city: string; severity: string; title: string; detail: string }[];
  policy: { cancellation: string; booking: string; baggage: string };
  sources: Source[]; recommended_id: string; template_version: string; protocol_version: string; limitations: string;
}
export interface Invocation { provider: string; method: string; protocol: string; duration_ms: number; outcome: string; correlation_id: string }
export interface RequestRecord {
  id: string; status: string; created_at: string; correlation_id: string; result: PlanResult | null;
  error: { category: string; message: string; retryable: boolean } | null; invocations?: Invocation[];
  payload: { cities: string[]; budget: number; start_date: string; end_date: string };
}
export interface Capability {
  name: string; kind: 'tool' | 'resource' | 'prompt'; description: string; provider: string;
  owner: string; enabled: boolean; approved: boolean; side_effect: boolean;
  input_schema: Record<string, unknown>; uri: string | null; protocol_version: string;
}
export interface Approval { id: string; option: Itinerary; status: string; expires_at: string; explanation: string }
export interface Audit { action: string; resource: string; outcome: string; correlation_id: string; created_at: string }
export interface History {
  requests: Pick<RequestRecord, 'id' | 'status' | 'created_at' | 'correlation_id'>[];
  audit: Audit[]; drafts: { id: string; approval_id: string; created_at: string }[];
}
export interface ErrorDetail { category: string; message: string; retryable: boolean; correlation_id: string }

export class ApiError extends Error {
  detail: ErrorDetail
  status: number
  constructor(detail: ErrorDetail, status: number) {
    super(detail.message)
    this.detail = detail
    this.status = status
  }
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  return request<T>(`/api/v1${path}`, options)
}

export async function specification<T>(): Promise<T> {
  return request<T>('/openapi.json')
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(url, {
      ...options,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'wayfarer', ...options.headers },
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiError({ category: 'network', message: 'The local service is unreachable. Check Docker Compose and inspect history before retrying a write.', retryable: true, correlation_id: 'not-issued' }, 0)
  }
  if (!response.ok) {
    const body: { error?: ErrorDetail } = await response.json()
    if (!body.error) {
      throw new ApiError({ category: 'invalid_response', message: 'The service returned an unexpected error format.', retryable: false, correlation_id: response.headers.get('X-Correlation-ID') ?? 'not-issued' }, response.status)
    }
    throw new ApiError(body.error, response.status)
  }
  return response.json() as Promise<T>
}

export function errorDetail(error: unknown): ErrorDetail {
  if (error instanceof ApiError) return error.detail
  console.error('Unexpected client failure', error)
  return { category: 'client_error', message: 'An unexpected client error occurred. Inspect history before retrying.', retryable: false, correlation_id: 'not-issued' }
}

export const money = (amount: number) => new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(amount)
export const timestamp = (value: string) => new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
