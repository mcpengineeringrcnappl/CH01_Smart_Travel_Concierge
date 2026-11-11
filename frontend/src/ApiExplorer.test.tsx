import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ApiExplorer from './ApiExplorer'

const spec = {
  info: { title: 'Test API', version: '2', description: 'Contract' },
  paths: {
    '/api/v1/health': { get: { summary: 'Check readiness', tags: ['Operations'], responses: { '200': { description: 'Ready' } } } },
    '/api/v1/requests': { post: { summary: 'Generate options', tags: ['Planning'], requestBody: { content: { 'application/json': { schema: { $ref: '#/components/schemas/PlanInput' } } } }, responses: { '200': { description: 'Planned' } } } },
  }, components: { schemas: { PlanInput: { type: 'object', properties: { budget: { type: 'integer' } } } } },
}
afterEach(() => vi.unstubAllGlobals())
describe('live OpenAPI explorer', () => {
  it('renders all operations, resolves schemas and safely exercises a GET', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(url === '/openapi.json' ? spec : { database_engine: 'PostgreSQL' }))))
    render(<ApiExplorer workspaceId="europe" />)
    await screen.findByText('/api/v1/health')
    expect(screen.getByRole('link', { name: /Open Swagger UI/ })).toHaveAttribute('href', '/docs')
    await userEvent.click(screen.getByText('/api/v1/health'))
    await userEvent.click(screen.getByRole('button', { name: 'Try GET with current session' }))
    expect(await screen.findByText(/"database_engine": "PostgreSQL"/)).toBeVisible()
    await userEvent.type(screen.getByRole('textbox', { name: 'Search API documentation' }), 'planning')
    expect(screen.queryByText('/api/v1/health')).not.toBeInTheDocument()
    await userEvent.click(screen.getByText('/api/v1/requests'))
    expect(screen.getAllByText(/"budget"/).length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: /Try POST/ })).not.toBeInTheDocument()
  })
  it('surfaces schema loading failure with a retry', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Offline')))
    render(<ApiExplorer workspaceId="europe" />)
    expect(await screen.findByRole('alert')).toHaveTextContent('unreachable')
    expect(screen.getByRole('button', { name: 'Retry schema loading' })).toBeVisible()
  })
})
