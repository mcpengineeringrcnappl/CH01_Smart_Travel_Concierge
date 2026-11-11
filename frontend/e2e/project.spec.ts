import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import path from 'node:path'
import { quizzes, topics } from '../src/knowledge'

const screenshotDir = path.resolve(import.meta.dirname, '../../docs/screenshots')
async function capture(page: Page, filename: string) {
  await page.screenshot({ path: path.join(screenshotDir, filename), animations: 'disabled' })
}
async function login(page: Page) {
  await page.goto('/plan')
  await page.getByRole('button', { name: 'Explore the demo' }).click()
  await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible()
  await expect(page.getByText('Discovering approved MCP capabilities…')).toBeHidden()
}

test('real MCP plan, independent confirmation and PostgreSQL audit history', async ({ page }) => {
  await login(page)
  await page.getByRole('button', { name: 'Generate itinerary', exact: true }).click()
  await expect(page.locator('.itinerary-card')).toHaveCount(3)
  await expect(page.getByRole('button', { name: 'Generate itinerary', exact: true })).toBeEnabled()
  await expect(page.locator('.source-grid > div')).toHaveCount(5)
  await page.getByText('Request & protocol evidence', { exact: true }).click()
  await expect(page.locator('.evidence-panel details p')).toHaveCount(5)
  const preview = page.locator('.itinerary-card.recommended').getByRole('button')
  await preview.click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
  await preview.click()
  await page.getByRole('button', { name: 'Confirm & save draft' }).click()
  await expect(page.getByRole('status')).toContainText('No booking or payment was made')
  await page.evaluate(() => scrollTo(0, 0))
  await capture(page, '01-planner.png')
  await page.locator('.results-section').evaluate(el => el.scrollIntoView({ block: 'start' }))
  await capture(page, '09-generated-options.png')
  await page.getByRole('button', { name: 'History & audit', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Security & action audit' })).toBeVisible()
  await expect(page.getByText('save itinerary draft', { exact: false }).first()).toBeVisible()
  await capture(page, '08-history.png')
})

test('knowledge navigation, all topics, assessment grading and glossary', async ({ page }) => {
  await login(page)
  await page.getByRole('button', { name: 'Knowledge Base', exact: true }).click()
  await expect(page.getByRole('navigation', { name: 'Knowledge Base topics' }).getByRole('button')).toHaveCount(7)
  await page.getByRole('button', { name: 'About this Project', exact: true }).click()
  await expect(page.getByText('PostgreSQL 17', { exact: true })).toBeVisible()
  await capture(page, '02-knowledge-base.png')
  await page.getByRole('button', { name: 'Explain the Code', exact: true }).click()
  await expect(page).toHaveURL(/\/knowledge\/code$/)
  await expect(page.getByText('One file per MCP server', { exact: true })).toBeVisible()
  await capture(page, '03-code-walkthrough.png')
  await page.getByRole('button', { name: 'Term glossary', exact: true }).click()
  await page.getByRole('textbox').fill('idempotency')
  await expect(page.getByText('Idempotency', { exact: true })).toBeVisible()
  await expect(page.getByText('Circuit breaker', { exact: true })).toBeHidden()
  await page.getByRole('button', { name: 'Check My Understanding', exact: true }).click()
  for (const topic of topics) {
    await page.getByRole('button', { name: `${topic.title} 7 questions` }).click()
    await expect(page.locator('.quiz-question')).toHaveCount(7)
  }
  await page.getByRole('button', { name: 'About this Project 7 questions' }).click()
  for (let index = 0; index < quizzes.about.length; index++) {
    const question = quizzes.about[index]
    await page.locator('.quiz-question').nth(index).getByRole('radio', { name: question.options[question.correct], exact: true }).check()
  }
  await page.getByRole('button', { name: 'Check my answers' }).click()
  await expect(page.getByRole('status')).toContainText('7 / 7')
  await expect(page.locator('.answer-explanation')).toHaveCount(7)
  await page.evaluate(() => scrollTo(0, 0))
  await capture(page, '05-understanding.png')
})

test('live API explorer and Swagger read/write contracts work on the same origin', async ({ page }) => {
  await login(page)
  await page.getByRole('button', { name: 'API Explorer', exact: true }).click()
  await expect(page.locator('.api-operation')).toHaveCount(17)
  await page.getByRole('textbox', { name: 'Search API documentation' }).fill('health')
  await page.getByText('/api/v1/health', { exact: true }).click()
  await page.getByRole('button', { name: 'Try GET with current session' }).click()
  await expect(page.locator('.live-api-response')).toContainText('"database_engine": "PostgreSQL"')
  await capture(page, '04-api-explorer.png')
  await page.goto('/docs')
  await expect(page.locator('.swagger-ui')).toBeVisible()
  await expect(page.locator('.opblock')).toHaveCount(17)
  const loginOperation = page.locator('.opblock-post').filter({ has: page.locator('.opblock-summary-path', { hasText: '/api/v1/session' }) })
  await loginOperation.locator('.opblock-summary-control').click()
  await loginOperation.getByRole('button', { name: 'Try it out' }).click()
  await loginOperation.locator('textarea').fill(JSON.stringify({ identity: 'alice' }))
  const response = page.waitForResponse(r => r.url().endsWith('/api/v1/session') && r.request().method() === 'POST')
  await loginOperation.getByRole('button', { name: 'Execute', exact: true }).click()
  expect((await response).status()).toBe(200)
  await page.evaluate(() => scrollTo(0, 0))
  await capture(page, '06-swagger.png')
  await page.goto('http://localhost:8001/docs')
  await expect(page.locator('.opblock')).toHaveCount(17)
  const directLogin = page.locator('.opblock-post').filter({ has: page.locator('.opblock-summary-path', { hasText: '/api/v1/session' }) })
  await directLogin.locator('.opblock-summary-control').click()
  await directLogin.getByRole('button', { name: 'Try it out' }).click()
  await directLogin.locator('textarea').fill(JSON.stringify({ identity: 'alice' }))
  const directResponse = page.waitForResponse(r => r.url().endsWith('/api/v1/session') && r.request().method() === 'POST')
  await directLogin.getByRole('button', { name: 'Execute', exact: true }).click()
  expect((await directResponse).status()).toBe(200)
})

test('responsive routes have no horizontal overflow and respect reduced motion', async ({ page }) => {
  await login(page)
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 })
    for (const route of ['/plan', '/knowledge/about', '/knowledge/code', '/knowledge/tools', '/knowledge/glossary', '/knowledge/workflow', '/api', '/quiz', '/capabilities', '/history']) {
      await page.goto(route)
      await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible()
      await expect(page.getByText('Discovering approved MCP capabilities…')).toBeHidden()
      const layout = await page.evaluate(() => ({ width: innerWidth, actual: document.documentElement.scrollWidth }))
      expect(layout.actual, `${route} at ${width}px`).toBeLessThanOrEqual(layout.width)
      if (width === 390 && route === '/knowledge/about') await capture(page, '07-mobile.png')
    }
  }
  await page.goto('/knowledge/about')
  expect(await page.locator('.architecture-node').first().evaluate(el => getComputedStyle(el).animationName)).toBe('none')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  expect(await page.locator('.architecture-node').first().evaluate(el => getComputedStyle(el).animationName)).toBe('node-glow')
})
