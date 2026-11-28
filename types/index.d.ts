export type TodoGroup = { heading: string; items: string[] }
export type Backlog = {
  project: string
  source: string
  groups: TodoGroup[]
  done: number
  open: number
  error?: string
}

declare module 'claude-code' {
  interface PluginState {
    'backlog-todo': { backlog: Shaped<Backlog> }
  }
}
