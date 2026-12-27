import { theoryRules } from './index.ts'
import type { Task } from '../engine/model.ts'

const devices = (title: string, ids: string[]): [string, string[]] => [title, ids.map(id => 'p22-' + id)]

const sections: Partial<Record<Task, [string, string[]][]>> = {
  7: [
    ['Существительные', ['gram-genitive', 'gram-plural', 'gram-case']],
    ['Числительные и местоимения', ['gram-number', 'gram-ordinal', 'gram-both', 'gram-pronoun']],
    ['Глагол и его формы', ['gram-command', 'gram-verb', 'gram-participle']],
    ['Сравнение и образование слов', ['gram-degree', 'gram-formation']],
  ],
  8: [
    ['Грамматическая основа и связь слов', ['p8-subject', 'p8-case', 'p8-tense', 'p8-num']],
    ['Обороты и приложение', ['p8-part', 'p8-adv', 'p8-name']],
    ['Построение предложения', ['p8-row', 'p8-speech', 'p8-complex']],
  ],
  22: [
    devices('Звукопись', ['аллитерация', 'ассонанс']),
    devices('Тропы', ['эпитет', 'сравнение', 'метафора', 'олицетворение', 'метонимия', 'гипербола', 'литота']),
    devices('Повтор и параллелизм', ['лексический-повтор', 'анафора', 'эпифора', 'синтаксический-параллелизм']),
    devices('Сопоставление и усиление', ['антитеза', 'градация']),
    devices('Построение фразы', ['инверсия', 'парцелляция', 'бессоюзие', 'многосоюзие']),
    devices('Вопрос, восклицание и обращение', ['риторический-вопрос', 'риторическое-восклицание',
      'риторическое-обращение', 'вопросно-ответная-форма-изложения']),
  ],
}

export function ruleSections(task: Task, tag = '') {
  const remaining = new Map(theoryRules.filter(r => r.task === task && (!tag || r.id === tag)).map(r => [r.id, r]))
  const groups = []
  if (!tag) for (const [title, ids] of sections[task] ?? []) {
    const rules = ids.flatMap(id => {
      const rule = remaining.get(id)
      remaining.delete(id)
      return rule ? [rule] : []
    })
    if (rules.length) groups.push({ title, rules })
  }
  if (remaining.size) groups.push({ title: '', rules: [...remaining.values()] })
  return groups
}
