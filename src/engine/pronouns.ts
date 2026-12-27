import { lapse, nextInterval, type Interval } from './repetition.ts'

const groups = {
  личные:'[Я] читаю.|[Ты] прав.|[Он] пришёл.|[Она] поёт.|[Оно] растёт.|[Мы] готовы.|[Вы] успели.|[Они] ушли.|Вижу [его].|Позвали [её].|Ждём [их].|Помоги [мне].|У [нас] гости.',
  возвратные:'Он узнал [себя].|Я купил [себе] книгу.|Она гордится [собой].|Мы говорили о [себе].',
  притяжательные:'[Мой] дом.|[Твой] голос.|[Наш] класс.|[Ваш] билет.|Я взял [свой] зонт.|[Его] книга.|[Её] письмо.|[Их] сад.',
  указательные:'[Этот] город.|[Тот] дом.|[Такой] день.|[Таков] итог.|[Столько] снега!|На [сей] раз.',
  определительные:'[Весь] класс пришёл.|[Каждый] ответил.|[Любой] справится.|[Всякий] знает.|Я [сам] решу.|В тот [самый] день.|[Другой] путь.|[Иной] способ.',
  вопросительные:'[Кто] пришёл?|[Что] случилось?|[Какой] цвет тебе нравится?|[Чей] это шарф?|[Который] час?|[Сколько] книг на полке?|[Каков] итог?',
  относительные:'Я знаю, [кто] пришёл.|Вот всё, [что] я нашёл.|Я знаю, [какой] цвет ты выбрал.|Вот поэт, [чей] стих я выучил.|Дом, [который] мы купили, пуст.|Я помню, [сколько] книг прочёл.|Я понял, [каков] замысел.',
  отрицательные:'[Никто] не пришёл.|[Ничто] не мешает.|[Никакой] ошибки нет.|Он не взял [ничьей] книги.|[Некого] спросить.|[Нечего] добавить.|[Никому] не сказал.',
  неопределённые:'[Кто-то] постучал.|Возьми [что-нибудь].|Позови [кого-либо].|[Некто] вошёл.|Я увидел [нечто] странное.|[Несколько] дней прошло.|[Некоторые] согласились.|[Некий] прохожий.|[Кое-кто] опоздал.|[Какой-то] шум.'
}
export const words=Object.entries(groups).flatMap(([group,examples])=>examples.split('|').map(text=>{
  const [before,word,after]=text.split(/[\[\]]/)
  return {group,before,word,after,id:group+'-'+word.toLowerCase()}
}))
type Word=typeof words[number]
export type Memory={ last?:string; schedule:Record<string,Interval & {stamp?:number;synced?:boolean}>; previous?:string[] }
export type Quiz={target:string; items:Word[]; picks:number[]; checked:boolean}
const randomOrder=<T,>(list:T[])=>list.map(value=>({value,r:Math.random()})).sort((a,b)=>a.r-b.r).map(x=>x.value)

// Space cards by the remaining workload. An empty queue stays silent.
export function pronounGap(memory:Memory,day:number){
  const pending=new Set<string>()
  let due=0, missed=0
  for(const {id} of words){
    const entry=memory.schedule[id]
    if(pending.has(id) || (entry && entry.due>day))continue
    pending.add(id)
    if(entry) {
      due++
      if(entry.level<0) missed++
    }
  }
  if(!pending.size)return Infinity
  if(missed)return 12
  if(due)return Math.max(14,19-Math.ceil(due/3))
  return Math.max(20,29-Math.ceil(pending.size/7))
}

export function generate(memory:Memory,day:number,avoid=memory.last,auto=false,bank=words):Quiz {
  const rank=(w:Word)=>{
    const entry=memory.schedule[w.id]
    if(!entry)return 2
    if(entry.level<0)return 0
    return entry.due<=day?1:3
  }
  const ranked=randomOrder(bank).sort((a,b)=>rank(a)-rank(b) ||
    Number(memory.previous?.includes(a.id)??false)-Number(memory.previous?.includes(b.id)??false))
  const candidates=auto?ranked.filter(w=>rank(w)<3):ranked
  const target=(candidates.find(w=>w.group!==avoid)??candidates[0]??ranked[0]).group
  const unique=ranked.filter((w,i)=>ranked.findIndex(x=>x.id===w.id)===i)
  const positives=unique.filter(w=>w.group===target && (!auto || rank(w)<3))
  const minimum=Math.max(1,10-unique.filter(w=>w.group!==target).length)
  // Some topics have fewer than nine distractors. Fill remaining slots
  // with known examples without promoting them ahead of schedule.
  if(positives.length<minimum)positives.push(...unique.filter(w=>w.group===target&&!positives.includes(w)).slice(0,minimum-positives.length))
  const count=minimum+Math.floor(Math.random()*(Math.max(minimum,Math.min(5,positives.length))-minimum+1))
  const items=randomOrder([...positives.slice(0,count),...unique.filter(w=>w.group!==target).slice(0,10-count)])
  return {target,items,picks:[],checked:false}
}
export function matches(q:Quiz,i:number){
  return q.picks.includes(i)===(q.items[i].group===q.target)
}
export function grade(q:Quiz,memory:Memory,day:number):Memory {
  const schedule={...memory.schedule}
  q.items.forEach((w,i)=>{
    if(!matches(q,i))schedule[w.id]=lapse(schedule[w.id],day)
    // Rejecting a distractor does not prove the learner knows its category.
    else if(w.group===q.target)schedule[w.id]=nextInterval(schedule[w.id],day)
  })
  return {schedule,last:q.target,previous:q.items.map(w=>w.id)}
}
