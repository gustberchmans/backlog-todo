import { test, expect } from 'claude-code/testing'
import { groupIssues, parseMarkdown } from './register'

test('heading style: DONE tiers count as done, plain sections become ideas', async () => {
  const md = [
    '# Backlog',
    '## Search feature',
    '### Tier 1 — Basic — DONE (2026-01-01)',
    '### Tier 2 — Filters — DONE (2026-01-02)',
    '### Tier 3 — Saved searches',
    '## Dark mode',
    'Not started.',
  ].join('\n')
  const b = parseMarkdown(md)
  expect(b.done).toBe(2)
  expect(b.open).toBe(2)
  expect(b.groups[0]).toEqual({ heading: 'Search feature', items: ['Tier 3 — Saved searches'] })
  expect(b.groups[1]).toEqual({ heading: 'Ideas', items: ['Dark mode'] })
})

test('checkbox style: NEXT UP first, counts boxes', async () => {
  const md = [
    '## Later',
    '### L-01: Polish',
    '- [x] done thing',
    '- [ ] open thing',
    '## NEXT UP',
    '### N-01: Release',
    '- [ ] **Run** deploy',
  ].join('\n')
  const b = parseMarkdown(md)
  expect(b.open).toBe(2)
  expect(b.done).toBe(1)
  expect(b.groups[0]?.heading).toBe('N-01: Release')
  expect(b.groups[0]?.items[0]).toBe('Run deploy')
})

test('issues group by priority label', async () => {
  const issue = (number: number, labels: string[]) => ({
    number,
    title: `Issue ${number}`,
    labels: { nodes: labels.map(name => ({ name })) },
    projectItems: { nodes: [] },
  })
  const groups = groupIssues([issue(1, ['p1', 'bug']), issue(2, [])])
  expect(groups[0]).toEqual({ heading: 'P1', items: ['#1 Issue 1 [bug]'] })
  expect(groups[1]?.heading).toBe('No priority')
})
