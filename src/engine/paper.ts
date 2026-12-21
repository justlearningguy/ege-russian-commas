import { links, statementNote } from './paperNotes.ts'
import bank from '../data/reshu.json' with {type:'json'}
import { paperRules } from '../rules/reshu.ts'
import type { Attempt, Exercise, Task } from './model.ts'

type Paper = NonNullable<Exercise['paper']>
const rules = new Map(paperRules.map(r=>[r.id,r]))
const syntax:[RegExp,string][] = [
  [/деепричаст/,'adv'],[/причаст/,'part'],[/однород/,'row'],[/приложен/,'name'],
  [/косвен/,'speech'],[/падеж/,'case'],[/связи/,'subject'],[/сложн/,'complex'],
  [/числител/,'num'],[/видо-/,'tense'],
]
const gap:[RegExp,string][] = [
  [/нареч/,'adv'],[/местоимен/,'pron'],[/предлог/,'prep'],[/вводн/,'intro'],
  [/частиц/,'part'],[/числител/,'num'],[/союз/,'conj'],
]
function tags(task:Task,p:Paper){
  const id=(s:string)=>'p'+task+'-'+s
  if(task===8) return p.left!.map(name=>id(syntax.find(([re])=>re.test(name))![1]))
  if(task===22) return [...p.keys[0]].map(d=>id(p.opts![+d-1].replaceAll(' ','-')))
  if(task===1) return [id(gap.find(([re])=>re.test(p.ask.split(',')[0]))![1])]
  if(task===13 || task===14) return [id(/СЛИТНО/.test(p.ask)?'joined':/ДЕФИС/.test(p.ask)?'dash':'apart')]
  if(task===15) return [id(p.ask.includes('НН')?'two':'one')]
  if(task===25) return [id(/антоним/.test(p.ask)?'opposite':/синоним/.test(p.ask)?'similar':/фразеологизм/.test(p.ask)?'phrase':'word')]
  return [paperRules.find(r=>r.task===task)!.id]
}

export const paperPool:Exercise[]=bank.rows.map(({task,text,id,...row})=>{
  const taskNumber=task as Task
  const paper={...row,body:text===undefined?undefined:bank.texts[text]}
  const ruleTags=tags(taskNumber,paper)
  return {id:'reshu-'+task+'-'+id,taskNumber,paper,ruleTags,source:'reshu',origin:'reshu',
    catalog:Number(id),key:'reshu',reference:'РЕШУ ЕГЭ · №'+id,fipiId:null,examYear:'2026-2027',
    sentence:(paper.left?.[0] || paper.body || paper.opts![0]).replaceAll('§','').slice(0,180),
    answers:[],explanation:rules.get(ruleTags[0])!.summary}
})
export const paperById=new Map(paperPool.map(q=>[q.id,q]))
export function incomplete(q:Exercise,draft=''){
  return !!q.paper && (q.paper.left ? !/^[1-9]{5}$/.test(draft) : !draft.trim())
}
const normalize=(s:string)=>s.toLowerCase().normalize('NFC').replaceAll('ё','е').replace(/[\s,–—-]/g,'')
export function comparePaper(q:Exercise,draft:string){
  const p=q.paper!, mistakes:Attempt['mistakes']=[]
  let missing:number[]=[], extra:number[]=[]
  if(p.left){
    for(const [i,tag] of q.ruleTags.entries()){
      if(p.keys[0][i]!==draft[i]){
        missing.push(i+1)
        mistakes.push({tag,kind:'missing'})
      }
    }
  }else if(p.opts || q.taskNumber===15){
    const digits=[...draft.replace(/[\s,]/g,'')]
    const distance=(key:string)=>[...key].filter(x=>!digits.includes(x)).length+digits.filter(x=>!key.includes(x)).length
    const key=p.keys.reduce((a,b)=>distance(a)<=distance(b)?a:b)
    missing=[...key].filter(d=>!digits.includes(d)).map(Number)
    extra=digits.filter((d,i)=>!key.includes(d)||digits.indexOf(d)!==i).map(Number)
    if(missing.length) mistakes.push({tag:q.ruleTags[0],kind:'missing'})
    if(extra.length) mistakes.push({tag:q.ruleTags[0],kind:'extra'})
  }else if(!p.keys.some(k=>q.taskNumber===26?k===draft.trim():normalize(k)===normalize(draft))){
    mistakes.push({tag:q.ruleTags[0],kind:'missing'})
  }
  return {correct:!mistakes.length,mistakes,missing,extra}
}

const phrases = 'по причине|всё же|невзирая на|к примеру|в частности|потому что|потому как|в соответствии с|как раз|в течение|на протяжении|лишь только|всего лишь|с помощью|при помощи|только лишь|а следовательно|иначе говоря|таким образом|иными словами|другими словами|так как|в связи с|наряду с|в отличие от|несмотря на то что|невзирая на то что|для того чтобы|несмотря на|за счёт|в силу|спрашиваю отвечают|спрашиваю отвечает|сплошь и рядом|не в состоянии|мастер ученик|ученик мастер|раньше теперь|теперь раньше|справа слева|слева справа|на поле брани|поле брани|не в себе|правая рука|ещё раз|в конце концов|сделала усилие|подняла глаза|радость скорбь|скорбь радость|живую мёртвому|живой мёртвому|богатство нищете|нищете богатство|первых последних|старому новое|новое старому|красивы уродлив|красивых уродлив|может быть|оставили в покое|на своём месте|доля судьбу|доля судьба|время от времени|в самом деле|ведут себя|ведёшь себя|в сущности|повис на хвосте|без конца|умирает от голода|ненавидеть любим|любим ненавидеть|всегда редко|редко всегда|впереди сзади|широкой узкая|всё равно|во весь дух|ночью днём|днём ночью'.split('|')
const pretty=(s:string)=>phrases.find(x=>normalize(x)===normalize(s))??s
export function displayKey(q:Exercise){
  return [...new Set(q.paper!.keys.map(pretty))].join(' или ')
}

function sentences(body:string){
  const result=new Map<number,string>()
  for(const m of body.matchAll(/\((\d+)\)([\s\S]*?)(?=\(\d+\)|\s*\(По |$)/g))result.set(+m[1],m[2].trim())
  return result
}
const letters='АБВГД'
export function paperReview(q:Exercise,draft:string):{title:string;quote:string;note:string;wrong?:boolean;problem?:string}[]{
  const p=q.paper!, n=q.taskNumber, key=p.keys[0], body=p.body??''
  const {missing,extra}=comparePaper(q,draft)
  const rule=(i=0)=>rules.get(q.ruleTags[i])!
  if(p.left) return p.left.map((s,i)=>({
    title:letters[i]+' → '+key[i]+' · '+rule(i).title,
    quote:n===8?p.opts![+key[i]-1]:s,
    note:rule(i).summary,wrong:missing.includes(i+1),problem:'выбрано '+draft[i]
  }))
  const lines=sentences(body)
  const range=(a:number,b:number)=>Array.from(lines).filter(([k])=>k>=a && k<=b).map(([k,s])=>'('+k+') '+s).join(' ')
  if(n===1){
    const source=q.catalog===38805?p.ask:body
    const marker=source.match(/<[^>]{0,8}>|\[(?:…|\.{3})\]|_{2,}/)??source.match(/\.\.\.|…/)
    const pos=marker?.index??0
    return [{title:'Проверка подстановкой',quote:source.slice(Math.max(0,pos-115),pos)+'§'+pretty(key)+'§'+source.slice(pos+(marker?.[0].length??0),pos+135),note:rule().summary}]
  }
  if(n===26) return [{title:'Сравните соседние предложения',quote:range(+key-1,+key),note:links[q.catalog!]??rule().summary}]
  if(n===25){
    const [a,b]=p.ask.match(/\d+/g)!.map(Number)
    const terms=p.keys.flatMap(k=>pretty(k).split(' ')).filter(w=>w.length>=3)
    const quote=Array.from(lines).filter(([k,s])=>k>=a&&k<=(b??a)&&terms.some(w=>normalize(s).includes(normalize(w)))).map(([k,s])=>'('+k+') '+s).join(' ')
    return [{title:'В тексте',quote:quote||range(a,b??a),note:rule().summary}]
  }
  const selected=(i:number)=>missing.includes(i)||(!extra.includes(i)&&draft.includes(String(i)))
  if(n===15) return Array.from(body.toLowerCase().matchAll(/[а-яё]*\((\d)\)[а-яё]*/gi),m=>{
    const i=+m[1], double=selected(i)===p.ask.includes('НН')
    return {title:i+' · '+(double?'НН':'Н'),quote:m[0].replace(/\(\d\)/,double?'§нн§':'§н§'),
      problem:selected(i)?'пропущено':'лишняя отметка',note:spellingN(m[0].replace(/\(\d\)/,double?'нн':'н'),double),wrong:missing.includes(i)||extra.includes(i)}
  })
  return p.opts!.map((s,j)=>{
    const i=j+1, yes=selected(i), wrong=missing.includes(i)||extra.includes(i)
    let quote=s,note=''
    if(p.fill){
      const fill=p.fill[j]
      let k=0
      if(fill)quote=s.replace(/\.{2,}/g,()=>{const c=fill[k++];return c==='·'?'':'§'+c+'§'})
      note=(fill?[...fill].map(c=>c==='·'?'без вставки':c).join(' · ').toUpperCase()+'. ':'')+(yes?'Во всех словах одна и та же буква.':'Буквы в ряду различаются.')
    }else if(n===13||n===14){
      const join=p.ask.includes('ДЕФИС')?'-':p.ask.includes('СЛИТНО')?'':' '
      if(yes||n===13){
        const sep=yes?join:join?'':' '
        quote=s.replace(/[А-ЯЁ]*(?:\([А-ЯЁ]+\))+[А-ЯЁ]*/g,w=>'§'+w.replaceAll(')(',')').replace(/^\(|\)$/g,'').replace(/[()]/g,sep).toLowerCase()+'§')
        note=sep===' '?'Раздельное написание.':sep?'Через дефис.':'Слитное написание.'
        if(n===13) {
          if(/\(НИ\)\([А-ЯЁ]+\)/.test(s))note+=' Предлог разделяет ни и местоимение.'
          else if(/\(НЕ\)СМОТРЯ на/i.test(s))note+=sep?' Сохраняется значение действия «не глядя».':' Предлог выражает уступку. Можно заменить на «вопреки».'
          else if(sep && /(?:далеко|вовсе|отнюдь) \(НЕ\)/i.test(s))note+=' В этом контексте отрицание усилено.'
          else if(sep && /\(НЕ\)[А-ЯЁ]+, а /.test(s))note+=' Есть прямое противопоставление с союзом «а».'
          else if(!yes && wrong)note+=' '+rules.get('p13-'+(sep?'apart':'joined'))!.summary
        }

      }else note='Как минимум одно из написаний не соответствует условию.'
    }else if(n===2){
      const word=s.replaceAll('́','').split(/[ .]/)[0]
      const irregular:Record<string,string>={ИДТИ:'идёт',ВЫЙТИ:'вышел',ВОЙТИ:'вошли',ПРОЙТИ:'прошёл'}
      const forms=Array.from(body.matchAll(/§([^§]+)§/g))
      const hit=forms.find(m=>normalize(m[1])===normalize(irregular[word]??'')) ??
        forms.filter(m=>normalize(m[1]).startsWith(normalize(word.slice(0,3))))
          .sort((a,b)=>prefixLength(b[1],word)-prefixLength(a[1],word))[0]
      if(hit)quote='…'+body.slice(Math.max(0,hit.index-60),hit.index).replaceAll('§','')+
        hit[0]+body.slice(hit.index+hit[0].length,hit.index+hit[0].length+65).replaceAll('§','')+'…'
      note=(yes?'Толкование подходит. ':'Здесь слово употреблено в другом значении. ')+s
    }else if(n===24){
      const nums=s.match(/\d+/g)?.map(Number)??[]
      if(nums.length)quote=range(Math.min(...nums),Math.max(...nums))||s
      note=s+' '+statementNote(s)
    }else if(n===23 || n===3){
      const terms=new Set(normalizeTerms(s))
      const parts=n===23?[...lines.values()]:body.split(/[.!?]\s+/)
      const scored=parts.map(text=>({text,count:normalizeTerms(text).filter(w=>terms.has(w)).length})).sort((a,b)=>b.count-a.count)
      if(n===3)note=statementNote(s)
      if(scored[0]?.count>=2)note+=' ' + 'Для сопоставления — «'+scored[0].text+'»'
    }
    if(n===23 && !note)note='Сопоставьте действующее лицо, его поступок и мотив с рассказом. '+(yes?'Содержание подтверждает утверждение.':'Утверждение не подтверждается текстом.')
    return {title:i+' · '+(yes?'Выбираем':'Не выбираем'),quote,note,wrong,problem:yes?'пропущено':'лишняя отметка'}
  })
}
function prefixLength(form:string,word:string){
  const a=normalize(form),b=normalize(word)
  let length=0
  while(length<a.length && a[length]===b[length])length++
  return length
}
function normalizeTerms(s:string){
  return (s.toLowerCase().match(/[а-яё]{5,}/g)??[]).map(w=>w.slice(0,5))
}

function spellingN(word:string,double:boolean){
  if(/^(стеклянн|оловянн|деревянн)/.test(word))return 'Исключение из правила о суффиксе -ян-.'
  if(word==='именно')return 'Словарное написание частицы «именно» — с двумя н.'
  if(word==='генно')return 'Первая часть сложного слова образована от «генный». Две н сохраняются.'
  if(/^ветрен/.test(word)&&!double)return 'В слове «ветреный» без приставки пишется одна н. Сравните с «безветренный».'
  if(/^странн/.test(word))return 'В слове «странный» и производных от него сохраняются две н.'
  if(/^(длинн|сонн|истинн|старинн|туманн|каменн|осенн|весенн|пустынн|лунн)/.test(word)&&double)
    return 'Основа оканчивается на н. При добавлении суффикса -н- получается нн.'
  if(/(?:ованн|ёванн|еванн|ированн)/.test(word)&&double)
    return 'В полной форме на -ованный, -ёванный или -еванный пишется нн.'
  if(/нно$/.test(word)&&double)return 'Для наречия на -о и краткого прилагательного проверьте полную форму. Две н сохраняются.'
  if(/нн/.test(word)&&double)return 'Проверьте суффиксы -енн-, -онн- и признаки полного причастия. В этой форме сохраняются две н.'
  if(/н[аоы]?$/.test(word))return 'Проверьте, можно ли заменить форму глаголом действия. В кратком причастии одна н, а в наречии — столько же, сколько в исходном слове.'
  return 'Проверьте суффиксы -ин-, -ан-, -ян-. Если слово образовано от глагола, проверьте его вид, приставку и зависимые слова.'
}
