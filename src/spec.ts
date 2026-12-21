export type Field = {
  id: string // stable ASCII identifier, first field is required text title
  label: string
  type: 'text' | 'number' | 'date' | 'select' | 'textarea' | 'url'
  options?: string[]
}
export type Spec = {
  title: string
  description: string
  layout: 'list' | 'board' | 'cards' | 'ledger' | 'habit' | 'focus'
  color: string // #rrggbb
  groupBy?: string
  fields: Field[] // 1-8, board needs a select, ledger a number
  seed: Record<string, string>[] // initial example rows
}
export type Row = { id: string; values: Record<string, string>; done?: boolean; dates?: string[] }
export type Data = {
  rows: Row[]
  minutes?: number
  endsAt?: number
  remaining?: number
  sessions?: number
}
