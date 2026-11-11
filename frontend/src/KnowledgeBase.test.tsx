import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { KnowledgeBase, Understanding } from './KnowledgeBase'
import { quizzes, topics } from './knowledge'

describe('Knowledge Base and assessment', () => {
  it('has at least seven valid questions for every topic', () => {
    for (const topic of topics) {
      expect(quizzes[topic.id].length).toBeGreaterThanOrEqual(7)
      expect(new Set(quizzes[topic.id].map(q => q.prompt)).size).toBe(quizzes[topic.id].length)
      for (const question of quizzes[topic.id]) {
        expect(question.options).toHaveLength(4)
        expect(new Set(question.options).size).toBe(4)
        expect(question.options[question.correct]).toBeTruthy()
        expect(question.explanation.length).toBeGreaterThan(20)
      }
    }
  })
  it('explains the actual PostgreSQL architecture and demo boundary', () => {
    render(<KnowledgeBase topic="about" onExploreApis={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'About this Project' })).toBeVisible()
    expect(screen.getByText('PostgreSQL 17')).toBeVisible()
    expect(screen.getByText(/not production authentication/)).toBeVisible()
  })
  it('gives a separate walkthrough of both MCP server modules', () => {
    render(<KnowledgeBase topic="code" onExploreApis={vi.fn()} />)
    expect(screen.getByText('backend/app/travel_mcp.py / reference_mcp.py')).toBeVisible()
    expect(screen.getByText('One file per MCP server')).toBeVisible()
  })
  it('filters glossary definitions', async () => {
    render(<KnowledgeBase topic="glossary" onExploreApis={vi.fn()} />)
    await userEvent.type(screen.getByRole('textbox'), 'idempotency')
    expect(screen.getByText('Idempotency')).toBeVisible()
    expect(screen.queryByText('Circuit breaker')).not.toBeInTheDocument()
  })
  it('scores all seven answers, explains them and resets', async () => {
    render(<Understanding />)
    expect(screen.getByRole('button', { name: /Check my answers/ })).toBeDisabled()
    const groups = screen.getAllByRole('group')
    for (let index = 0; index < quizzes.about.length; index++) {
      const question = quizzes.about[index]
      await userEvent.click(within(groups[index]).getByRole('radio', { name: question.options[question.correct] }))
    }
    await userEvent.click(screen.getByRole('button', { name: /Check my answers/ }))
    expect(screen.getByRole('status')).toHaveTextContent('7 / 7')
    expect(screen.getAllByText('Correct.')).toHaveLength(7)
    expect(screen.getAllByRole('radio').every(radio => radio.hasAttribute('disabled'))).toBe(true)
    await userEvent.click(screen.getByRole('button', { name: 'Try this topic again' }))
    expect(screen.queryByText('7 / 7')).not.toBeInTheDocument()
  })
  it('shows seven questions for every assessment topic', async () => {
    render(<Understanding />)
    for (const topic of topics) {
      await userEvent.click(screen.getByRole('button', { name: `${topic.title}7 questions` }))
      expect(screen.getAllByRole('group')).toHaveLength(7)
    }
  })
})
