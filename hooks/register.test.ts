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

test('heading style: bullets under a heading are its sub-tasks', async () => {
  const md = [
    '# backlog.md',
    '- not under a section',
    '## M0 – Setup',
    '- **M0-1 Repo** · S · P1 · done · deps: –',
    '  AC: repo on GitHub.',
    '- **M0-2 Pick name** · S · P1 · todo (postponed) · deps: –',
    '## M1 – Core',
    '- **M1-1 Engine** · M · P1 · doing',
    '- **M1-2 Data** · S · ✅',
    '- ~~M1-3 Dropped~~',
    '### Polish',
    '- **M1-4 Sounds** · M · deps: M1-1 — click, cash',
    '- **M1-5 Icons** · done',
    '### Tier 9 — DONE',
    '- **M1-6 Old** · todo',
    '## Later (out of scope for the MVP – parking list)',
    '- Prestige loop',
    '## Dark mode',
  ].join('\n')
  const b = parseMarkdown(md)
  expect(b.done).toBe(5)
  expect(b.open).toBe(4)
  expect(b.groups).toEqual([
    { heading: 'M0 – Setup', items: ['M0-2 Pick name'] },
    { heading: 'M1 – Core', items: ['M1-1 Engine'] },
    { heading: 'M1 – Core / Polish', items: ['M1-4 Sounds'] },
    { heading: 'Ideas', items: ['Dark mode'] },
  ])
})

test('heading style: plain bullets use text before the dash', async () => {
  const b = parseMarkdown(['## M6 – Full', '- **M6-1 Ads in `rewards`** · M · deps: M5-7 — fallback', '- Music — later'].join('\n'))
  expect(b.groups[0]?.items).toEqual(['M6-1 Ads in rewards', 'Music'])
})
