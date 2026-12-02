import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Backlog, TodoGroup } from '../types'

const PANE = 'backlog-todo'
// Tried in order: a GUI-started session may not have Homebrew on its PATH.
const GH = ['gh', '/opt/homebrew/bin/gh', '/usr/local/bin/gh']
const GIT = ['git', '/usr/bin/git']
const FILES = ['backlog.md', 'BACKLOG.md', 'Backlog.md', 'TODO.md', 'todo.md']
const PRIORITIES = ['P0', 'P1', 'P2', 'P3']

type Counts = Pick<Backlog, 'groups' | 'done' | 'open'>

const EMPTY: Backlog = { project: '', source: '', groups: [], done: 0, open: 0 }
const backlog = atom({ plugin: 'backlog-todo', key: 'backlog' } as const, EMPTY, {
  shape: 'backlog-2',
})

const clean = (s: string) =>
  s.replace(/[^\p{L}\p{N}\p{Sc}\s—–():#/.,&+!?'%-]/gu, '').replace(/\s{2,}/g, ' ').trim()
const isDone = (heading: string) => /\bDONE\b/.test(heading)
// "Tier 1 — Basic — DONE (2026-01-01)" -> "Tier 1 — Basic"
const stripDone = (heading: string) => heading.replace(/\s*—?\s*\bDONE\b.*$/, '').trim()

// Checkbox style: every "- [ ]" item, grouped under its nearest heading.
// Groups under a "NEXT UP" section come first.
export const parseCheckboxes = (lines: string[]): Counts => {
  const groups: (TodoGroup & { section: string })[] = []
  let section = ''
  let current: (TodoGroup & { section: string }) | undefined
  let done = 0
  let open = 0
  for (const line of lines) {
    if (/^##\s/.test(line)) {
      section = clean(line.replace(/^##\s+/, ''))
      current = undefined
    } else if (/^###+\s/.test(line)) {
      current = { section, heading: clean(line.replace(/^###+\s+/, '')), items: [] }
      groups.push(current)
    } else if (/^\s*[-*] \[x\]/i.test(line)) {
      done++
    } else if (/^\s*[-*] \[ \]/.test(line)) {
      open++
      if (!current) {
        current = { section, heading: section || 'To do', items: [] }
        groups.push(current)
      }
      current.items.push(line.replace(/^\s*[-*] \[ \]\s*/, '').replace(/\*\*/g, ''))
    }
  }
  const withItems = groups.filter(g => g.items.length > 0)
  const isNext = (g: { section: string }) => /next up/i.test(g.section)
  const ordered = [...withItems.filter(isNext), ...withItems.filter(g => !isNext(g))]

  return { groups: ordered.map(g => ({ heading: g.heading, items: g.items })), done, open }
}

// A bullet task: "- **M1-4 Work screen UI** · L · P1 · done · deps: M1-2".
// Done when a "·"/"|"-separated field is "done", it carries a done marker
// (✅ ✔ ✓ or a DONE heading word), or the whole title is struck through.
const bulletDone = (body: string) =>
  body.split(/\s[·|]\s/).some(f => /^(done|completed?|finished)\b/i.test(f.trim())) ||
  /[✅✔✓]/u.test(body) ||
  isDone(body) ||
  /^~~.+~~/.test(body.trim())

// The bullet's title: its leading **bold** part, else the text before the
// first "·", "|" or " — " separator.
const bulletTitle = (body: string) => {
  const bold = body.match(/^\s*\*\*(.+?)\*\*/)
  const raw = bold ? bold[1]! : body.split(/\s[·|]\s|\s—\s/)[0]!
  return clean(raw.replace(/~~/g, '').replace(/`/g, ''))
}

// Out-of-scope sections ("Later (out of scope…)", "Parking lot") are not tasks.
const isParked = (heading: string) => /out of scope|parking|parked|icebox|won'?t do/i.test(heading)

type Node = { title: string; bullets: string[] }

// Heading style (no checkboxes): each ## is one item, or each of its ###
// sub-headings is one item. A heading with "DONE" in it counts as done.
// Top-level "- " bullets under a heading are that heading's sub-tasks.
export const parseHeadings = (lines: string[]): Counts => {
  const sections: (Node & { subs: Node[] })[] = []
  for (const line of lines) {
    if (/^##\s/.test(line)) sections.push({ title: clean(line.replace(/^##\s+/, '')), bullets: [], subs: [] })
    else if (/^###\s/.test(line)) {
      sections.at(-1)?.subs.push({ title: clean(line.replace(/^###\s+/, '')), bullets: [] })
    } else if (/^[-*+]\s+\S/.test(line)) {
      const s = sections.at(-1)
      if (s) (s.subs.at(-1) ?? s).bullets.push(line.replace(/^[-*+]\s+/, ''))
    }
  }
  const groups: TodoGroup[] = []
  const loose: string[] = []
  let done = 0
  let open = 0
  // Counts one heading's bullets; returns its open titles.
  const tally = (bullets: string[]) => {
    const items = bullets.filter(b => !bulletDone(b)).map(bulletTitle).filter(Boolean)
    done += bullets.length - items.length
    open += items.length
    return items
  }
  for (const s of sections) {
    if (isParked(s.title)) continue
    if (s.subs.length === 0 && s.bullets.length === 0) {
      if (isDone(s.title)) done++
      else {
        open++
        loose.push(s.title)
      }
      continue
    }
    // Bullets directly under the ## heading.
    const direct = isDone(s.title) ? (done += s.bullets.length, []) : tally(s.bullets)
    // ### sub-headings: one item each, or a group of their own bullets.
    const plain: Node[] = []
    const nested: TodoGroup[] = []
    for (const sub of s.subs) {
      if (sub.bullets.length === 0) plain.push(sub)
      else if (isDone(sub.title) || isDone(s.title)) done += sub.bullets.length
      else {
        const items = tally(sub.bullets)
        if (items.length > 0) nested.push({ heading: `${stripDone(s.title)} / ${stripDone(sub.title)}`, items })
      }
    }
    const openPlain = plain.filter(p => !isDone(p.title)).map(p => stripDone(p.title))
    done += plain.length - openPlain.length
    open += openPlain.length
    const items = [...direct, ...openPlain]
    if (items.length > 0) groups.push({ heading: stripDone(s.title), items })
    groups.push(...nested)
  }
  if (loose.length > 0) groups.push({ heading: 'Ideas', items: loose })

  return { groups, done, open }
}

export const parseMarkdown = (text: string): Counts => {
  const lines = text.split('\n')
  const hasBoxes = lines.some(l => /^\s*[-*] \[[ xX]\]/.test(l))
  return hasBoxes ? parseCheckboxes(lines) : parseHeadings(lines)
}

type Issue = {
  number: number
  title: string
  labels: { nodes: { name: string }[] }
  projectItems: { nodes: { fieldValueByName: { name?: string } | null }[] }
}

// GitHub: open issues grouped by the board's Priority field, else a p0-p3 label.
export const groupIssues = (issues: Issue[]): TodoGroup[] => {
  const buckets = new Map<string, string[]>()
  for (const i of issues) {
    const field = i.projectItems.nodes.map(n => n.fieldValueByName?.name).find(Boolean)
    const label = i.labels.nodes.map(l => l.name.toUpperCase()).find(l => PRIORITIES.includes(l))
    const p = field && PRIORITIES.includes(field) ? field : (label ?? 'none')
    const isBug = i.labels.nodes.some(l => l.name === 'bug')
    const list = buckets.get(p) ?? []
    list.push(`#${i.number} ${i.title}${isBug ? ' [bug]' : ''}`)
    buckets.set(p, list)
  }
  const anyPriority = PRIORITIES.some(p => buckets.has(p))

  return [...PRIORITIES, 'none']
    .filter(k => buckets.has(k))
    .map(k => ({
      heading: k === 'none' ? (anyPriority ? 'No priority' : 'Open issues') : k,
      items: buckets.get(k)!,
    }))
}

const QUERY = `query($owner:String!,$name:String!,$after:String){repository(owner:$owner,name:$name){
closed:issues(states:CLOSED){totalCount}
open:issues(states:OPEN,first:100,after:$after,orderBy:{field:CREATED_AT,direction:ASC}){
pageInfo{hasNextPage endCursor}
nodes{number title labels(first:20){nodes{name}}
projectItems(first:5){nodes{fieldValueByName(name:"Priority"){... on ProjectV2ItemFieldSingleSelectValue{name}}}}}}}}`

// Runs the first candidate executable that starts.
async function run($: EngineInterface, bins: string[], args: string[], cwd: string) {
  let lastError: unknown
  for (const bin of bins) {
    const r = await $.process.run([bin, ...args], { cwd, timeoutMs: 60_000 }).catch(err => {
      lastError = err
      return undefined
    })
    if (!r) continue
    if (r.exitCode !== 0) throw new Error(r.stderr.trim() || `${bin} exited ${r.exitCode}`)
    return r.stdout.trim()
  }
  throw lastError ?? new Error(`${bins[0]} not found`)
}

async function fromMarkdown($: EngineInterface, dirs: string[]) {
  for (const dir of dirs) {
    for (const name of FILES) {
      const text = await $.fs.read(`${dir}/${name}`).catch(() => undefined)
      if (typeof text === 'string') return { name, ...parseMarkdown(text) }
    }
  }
  return undefined
}

async function fromGitHub($: EngineInterface, cwd: string) {
  const repo = JSON.parse(await run($, GH, ['repo', 'view', '--json', 'owner,name'], cwd)) as {
    owner: { login: string }
    name: string
  }
  const issues: Issue[] = []
  let after: string | undefined
  let closed = 0
  for (let page = 0; page < 20; page++) {
    const args = ['api', 'graphql', '-f', `query=${QUERY}`, '-F', `owner=${repo.owner.login}`, '-F', `name=${repo.name}`]
    if (after) args.push('-F', `after=${after}`)
    const data = JSON.parse(await run($, GH, args, cwd)).data.repository
    closed = data.closed.totalCount
    issues.push(...data.open.nodes)
    if (!data.open.pageInfo.hasNextPage) break
    after = data.open.pageInfo.endCursor
  }
  return { slug: `${repo.owner.login}/${repo.name}`, groups: groupIssues(issues), open: issues.length, done: closed }
}

async function refresh($: EngineInterface) {
  const cwd = await $.session.cwd()
  const root = await run($, GIT, ['rev-parse', '--show-toplevel'], cwd).catch(() => cwd)
  const project = root.split('/').filter(Boolean).pop() ?? root
  let next: Backlog
  try {
    const md = await fromMarkdown($, [...new Set([cwd, root])])
    if (md) {
      next = { project, source: md.name, groups: md.groups, done: md.done, open: md.open }
    } else {
      const gh = await fromGitHub($, cwd).catch(() => undefined)
      next = gh
        ? { project, source: `GitHub Issues · ${gh.slug}`, groups: gh.groups, done: gh.done, open: gh.open }
        : { ...EMPTY, project, error: `No ${FILES[0]} or GitHub repo found in ${root}` }
    }
  } catch (err) {
    next = { ...EMPTY, project, error: String((err as Error).message ?? err).slice(0, 200) }
  }
  await update($, backlog, () => next)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'todo',
      description: "Show this project's to-dos (backlog.md or GitHub issues)",
    })
    void refresh($)
    $.clock.every(5 * 60_000, () => void refresh($))

    return next(e)
  })

  on('command.run', { command: 'todo' }, async $ => {
    await refresh($)
    const b = await read($, backlog)
    await $.ui.open({ id: PANE, title: `To-do · ${b.project}` })
    if (b.error) return { text: `To-do: ${b.error}` }

    return { text: `${b.project}: ${b.open} open, ${b.done} done (${b.source}).` }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const b = await read($, backlog)
    if (b.error) return <Text dimColor>{b.error}</Text>

    const total = b.open + b.done
    const pct = total === 0 ? 0 : Math.round((b.done / total) * 100)
    const width = 20
    const filled = Math.round((pct / 100) * width)

    return (
      <Box flexDirection="column">
        <Text weight="bold">
          {'█'.repeat(filled)}
          {'░'.repeat(width - filled)} {pct}%
        </Text>
        <Text dimColor>
          {b.open} open · {b.done} done · {b.source}
        </Text>
        {b.groups.flatMap(g => [
          <Box marginTop={1}>
            <Text weight="bold">
              {g.heading} ({g.items.length})
            </Text>
          </Box>,
          ...g.items.map(item => <Text>{'  ☐ '}{item}</Text>),
        ])}
      </Box>
    )
  })
}
