export const TASKS = [16, 17, 18, 19, 20, 21] as const
export const ALL_TASKS = [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,...TASKS,22,23,24,25,26] as const
export type Task = (typeof ALL_TASKS)[number]
export const titles: Record<Task, string> = {
  1: 'Средства связи в тексте',
  2: 'Лексическое значение слова',
  3: 'Стилистический анализ текста',
  8: 'Синтаксические нормы',
  9: 'Правописание корней',
  10: 'Правописание приставок',
  11: 'Правописание суффиксов',
  12: 'Окончания глаголов и суффиксы причастий',
  13: 'НЕ и НИ',
  14: 'Слитно, раздельно или через дефис',
  15: 'Н и НН',
  22: 'Средства выразительности',
  23: 'Содержание текста',
  24: 'Типы речи и логика текста',
  25: 'Лексический анализ',
  26: 'Связь предложений',
  4: 'Ударения',
  5: 'Паронимы',
  6: 'Лексические нормы',
  7: 'Грамматические нормы',
  16: 'Однородные члены и ССП',
  17: 'Обособленные члены предложения',
  18: 'Вводные конструкции и обращения',
  19: 'Сложноподчинённые предложения',
  20: 'Предложения с разными видами связи',
  21: 'Пунктуационный анализ',
}
export type StressRound={words:string[];forms:string[]}
export interface Exercise {
  round?:StressRound
  id: string
  source: 'fipi' | 'shkolkovo' | 'reshu' | 'wordlist'
  paper?: {ask:string; keys:string[]; body?:string; opts?:string[]; left?:string[]; fill?:string[]}
  grammar?: {word:string; keys:string[]}
  lexical?: {replace:boolean; multipleWords?:boolean; keys:string[]}
  paronym?: {keys:string[];word:string}
  stress?: {marked:string; context:string}
  alsoNavigator?: boolean
  schoolIds?: number[]
  catalog?: number
  answerCode?: string
  alternative?: number[]
  examYear?: '2026-2027'
  taskNumber: Task
  fipiId: string | null
  origin: 'reshu' | 'wordlist' | 'shkolkovo' | 'demo27' | 'demo26' | 'bank' | 'navigator' | 'open26' | 'method26' | 'import'
  reference: string
  ruleTags: string[]
  sentence?: string
  choices?: string[]
  /** Word boundaries, one array per sentence in task 16. */
  commaSlots?: number[][]
  /** One explanation code per required comma, in answer order. */
  steps?: string
  /** Task 21 target rule and rules present in each sentence. */
  group?: string
  reasons?: string[]
  multiple?: number[]
  sign?: 'тире' | 'двоеточие' | 'запятая'
  answers: number[]
  positions?: number[]
  focus?: Record<number, string>
  explanation: string
  /** In numbered KIM problems the answer key and a free punctuation drill differ. */
  key: 'school' | 'official' | 'text' | 'pending' | 'reshu' | 'wordlist'
}
export function validNotes(notes:unknown):notes is string[]{
  return Array.isArray(notes)&&notes.length<=32&&notes.every(x=>typeof x==='string'&&x.length<=12)
}
export interface Attempt {
  stressRound?:StressRound & {answer:number[];unknown:boolean}
  notes?:string[]
  paced?:true
  goalsWon?:true
  confidence?: 'sure'|'unsure'
  hintUsed?: boolean
  trial?: {id:string;block:number}
  facets?: string[]
  uid: string
  id: string
  task: Task
  date: number
  correct: boolean
  seconds: number
  tags: string[]
  mistakes: { tag: string; kind: 'extra' | 'missing' }[]
}
export interface Progress {
  history: Attempt[]
  saved: string[]
}
export type Mode = Task | 'vocab' | 'mini' | 'pronouns' | 'auto' | 'mistakes' | 'saved' | 'import'
export type Page = 'chat' | 'trainer' | 'theory' | 'stats' | 'saved' | 'settings' | 'sources'
export const plural = (n: number, forms = ['задание', 'задания', 'заданий']) =>
  n +
  ' ' +
  forms[n % 100 >= 11 && n % 100 <= 14 ? 2 : n % 10 === 1 ? 0 : n % 10 >= 2 && n % 10 <= 4 ? 1 : 2]
