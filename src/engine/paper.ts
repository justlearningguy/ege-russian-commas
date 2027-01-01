import nBases from '../data/nBases.json' with {type:'json'}
import { joinedReview } from './spelling.ts'
import { fillReview } from './letters.ts'
import { links, statementNote, textEvidence, lexicalNotes, connection } from './paperNotes.ts'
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

const deferred=(bank as {deferred?:number[]}).deferred
const waiting=new Map<string,{text:number;size:number}>()
const cleanBody=(task:number,source?:string)=>task===15?source?.replace(/([а-яё]) +(\(\d\)[а-яё])/gi,'$1$2'):source
export const passageLength=(q:Exercise)=>waiting.get(q.id)?.size
export async function preparePassages(){
  if(!waiting.size)return
  const {default:texts}=await import('../data/reshu.json?passages')
  for(const [id,{text,size}] of waiting){
    const q=paperById.get(id)!
    if(texts[text]?.length!==size)throw Error('Invalid passage')
    q.paper!.body=cleanBody(q.taskNumber,texts[text])
    waiting.delete(id)
  }
}

const sources=new Map<string,number>()
export const sharedTexts=new Map<string,string>()
export const passageId=(q:Exercise)=>sources.get(q.id)
export const paperPool:Exercise[]=bank.rows.map(({task,text,id,...row})=>{
  const taskNumber=task as Task
  const source=text===undefined?undefined:bank.texts[text]
  const paper={...row,body:cleanBody(task,source)}
  if(text!==undefined&&(task<=3||task>=23))sharedTexts.set('reshu-'+task+'-'+id,'text:'+text)
  if(text!==undefined&&task>=23)sources.set('reshu-'+task+'-'+id,text)
  if(text!==undefined&&deferred?.[text])waiting.set('reshu-'+task+'-'+id,{text,size:deferred[text]})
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
    const valid=/^[1-9]{5}$/.test(draft)
    if(!valid&&!mistakes.length)mistakes.push({tag:'outside',kind:'extra'})
    const points=!valid||missing.length>2?0:missing.length?1:2
    return {correct:points===2,mistakes,missing,extra,points}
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

const phrases = 'в котором|тем не менее|новое старому|по причине|всё же|невзирая на|к примеру|в частности|потому что|потому как|в соответствии с|как раз|в течение|на протяжении|лишь только|всего лишь|с помощью|при помощи|только лишь|а следовательно|иначе говоря|таким образом|иными словами|другими словами|так как|в связи с|наряду с|в отличие от|несмотря на то что|невзирая на то что|для того чтобы|несмотря на|за счёт|в силу|спрашиваю отвечают|спрашиваю отвечает|сплошь и рядом|не в состоянии|мастер ученик|ученик мастер|раньше теперь|теперь раньше|справа слева|слева справа|на поле брани|поле брани|не в себе|правая рука|ещё раз|в конце концов|сделала усилие|подняла глаза|радость скорбь|скорбь радость|живую мёртвому|живой мёртвому|богатство нищете|нищете богатство|первых последних|старому новое|новое старому|красивы уродлив|красивых уродлив|может быть|оставили в покое|на своём месте|доля судьбу|доля судьба|время от времени|в самом деле|ведут себя|ведёшь себя|в сущности|повис на хвосте|без конца|умирает от голода|ненавидеть любим|любим ненавидеть|всегда редко|редко всегда|впереди сзади|широкой узкая|всё равно|во весь дух|ночью днём|днём ночью'.split('|')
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
export function paperReview(q:Exercise,draft:string):{title:string;quote:string;note:string;notes?:string[];wrong?:boolean;problem?:string}[]{
  const p=q.paper!, n=q.taskNumber, key=p.keys[0], body=p.body??''
  const {missing,extra}=comparePaper(q,draft)
  const rule=(i=0)=>rules.get(q.ruleTags[i])!
  if(p.left) return p.left.map((s,i)=>{
    const wrong=missing.includes(i+1)
    const chosen=p.opts![+draft[i]-1]
    const other=n===22&&wrong&&chosen ? rules.get('p22-'+chosen.replaceAll(' ','-')) : undefined
    const contrast=other ? ' Вы выбрали «'+chosen+'». '+other.summary : ''
    return {
    title:letters[i]+' → '+key[i]+' · '+rule(i).title,
    quote:n===8?p.opts![+key[i]-1]:s,
    note:rule(i).summary+' Другой пример для сравнения — «'+rule(i).good+'».'+contrast,
    wrong,problem:draft[i]?'выбрано '+draft[i]:'нет ответа'
  }})
  const lines=sentences(body)
  const range=(a:number,b:number)=>Array.from(lines).filter(([k])=>k>=a && k<=b).map(([k,s])=>'('+k+') '+s).join(' ')
  if(n===1){
    const source=q.catalog===38805?p.ask:body
    const marker=source.match(/<[^>]{0,8}>|\[(?:…|\.{3})\]|_{2,}/)??source.match(/\.\.\.|…/)
    const answer=pretty(p.keys.find(k=>normalize(k)===normalize(draft))??key)
    const pos=marker?.index??0
    const before=source.slice(0,pos)
    const initial=/(?:^|[.!?])\s*(?:\(\d+\))?\s*$/.test(before)
    const inserted=initial?answer[0].toUpperCase()+answer.slice(1):answer
    const insertedText=before+'§'+inserted+'§'+source.slice(pos+(marker?.[0].length??0))
    const hint=connection(normalize(answer))
    return [{title:'Проверка подстановкой',quote:context(insertedText,pos,inserted.length+2,true),note:[hint,rule().summary].filter(Boolean).join(' ')}]
  }
  if(n===26) return [{title:'Связь предложений '+(+key-1)+' и '+key,quote:range(+key-1,+key),note:links[q.catalog!]??rule().summary}]
  if(n===25){
    const [a,b]=p.ask.match(/\d+/g)!.map(Number)
    const term=pretty(p.keys.find(k=>normalize(k)===normalize(draft))??key)
    const tokens=term.split(' ')
    const pattern=(/антоним|синоним/.test(p.ask)?tokens.join('|'):tokens.join('\\s+')).replace(/[её]/gi,'[её]')
    const re=new RegExp('(?<![а-яё])(?:'+pattern+')(?![а-яё])','giu')
    const quote=Array.from(lines).filter(([k])=>k>=a&&k<=(b??a))
      .map(([k,s])=>'('+k+') '+s.replace(re,'§$&§')).filter(s=>s.includes('§')).join(' ')
    return [{title:'В тексте · '+term,quote:quote||range(a,b??a),note:lexicalNotes[q.catalog!]??rule().summary}]
  }
  const selected=(i:number)=>missing.includes(i)||(!extra.includes(i)&&draft.includes(String(i)))
  if(n===15) return Array.from(body.toLowerCase().matchAll(/[а-яё]*\((\d)\)[а-яё]*/gi),m=>{
    const i=+m[1], double=selected(i)===p.ask.includes('НН')
    return {title:i+' · '+(double?'НН':'Н')+' · '+(selected(i)?'Выбираем':'Не выбираем'),quote:m[0].replace(/\(\d\)/,double?'§нн§':'§н§'),
      problem:selected(i)?'пропущено':'лишняя отметка',note:spellingN(m[0].replace(/\(\d\)/,double?'нн':'н'),double),wrong:missing.includes(i)||extra.includes(i)}
  })
  return p.opts!.map((s,j)=>{
    const i=j+1, yes=selected(i), wrong=missing.includes(i)||extra.includes(i)
    let quote=s,note='',criterion=''
    let notes:string[] | undefined
    if(p.fill){
      const review=fillReview(n,s,p.fill[j])
      quote=review.quote
      note=review.note
      notes=review.notes
    }else if(n===13||n===14){
      const review=joinedReview(q,j,yes)
      const goal=p.ask.includes('ДЕФИС')?'через дефис':p.ask.includes('СЛИТНО')?'слитно':'раздельно'
      criterion=' · нужно '+(n===14?'оба слова ':'')+goal
      quote=review.quote
      note=review.note
    }else if(n===2){
      const word=s.replaceAll('́','').split(/[ .]/)[0]
      const irregular:Record<string,string>={ИДТИ:'идёт',ВЫЙТИ:'вышел',ВОЙТИ:'вошли',ПРОЙТИ:'прошёл'}
      const forms=Array.from(body.matchAll(/§([^§]+)§/g))
      const hit=forms.find(m=>normalize(m[1])===normalize(irregular[word]??'')) ??
        forms.filter(m=>normalize(m[1]).startsWith(normalize(word.slice(0,3))))
          .sort((a,b)=>prefixLength(b[1],word)-prefixLength(a[1],word))[0]
      if(hit)quote=context(body,hit.index,hit[0].length)
      note=(yes?'При подстановке смысл сохраняется. ':'При подстановке смысл меняется. ')+s
    }else if(n===24 || n===23 || n===3){
      const inverted=(n===23&&/не соответствуют/i.test(p.ask))||(n===24&&/ошибочн/i.test(p.ask))
      const valid=yes!==inverted
      const verdict=valid?'Утверждение верно. ':'Утверждение неверно. '
      const evidence=textEvidence[q.catalog!]?.[i]
      if(n===24){
        const nums=s.match(/\d+/g)?.map(Number)??[]
        if(nums.length)quote=range(Math.min(...nums),Math.max(...nums))||s
        note=verdict+(quote===s?'':s+' ')+(evidence??statementNote(s))
      }else{
        const terms=new Set(normalizeTerms(s))
        const parts=n===23?Array.from(lines,([k,t])=>'('+k+') '+t):body.split(/(?<=[.!?])\s+/)
        const scored=parts.map(text=>({text,count:[...new Set(normalizeTerms(text))].filter(w=>terms.has(w)).length})).sort((a,b)=>b.count-a.count)
        note=verdict+(evidence??(n===3?statementNote(s):'Проверьте по отдельности, кто действовал, что произошло и какую причину называет автор.'))
        if(!evidence&&scored[0]?.count>=2)note+=' Для сопоставления — «'+scored[0].text+'»'
      }
      if(inverted)note+=' По условию выбираем только неверные утверждения.'
    }
    return {title:i+' · '+(yes?'Выбираем':'Не выбираем')+criterion,quote,note,notes,wrong,problem:yes?'пропущено':'лишняя отметка'}
  })
}
// Keep the complete sentence and only the markup of the target word.
function context(text:string,offset:number,size:number,previous=false){
  const before=text.slice(0,offset).replaceAll('§','')
  const after=text.slice(offset+size).replaceAll('§','')
  const start=[...before.matchAll(/[.!?…]\s+(?=[А-ЯЁ«(])/g)].at(previous?-2:-1)
  const end=after.search(/[.!?…](?=\s+[А-ЯЁ«(])/)
  return before.slice(start?start.index+start[0].length:0)+text.slice(offset,offset+size)+after.slice(0,end<0?undefined:end+1)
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

const participleClues:Record<string,string>={
  глаженные:'давно', читанной:'им', мощённое:'плиткой', писанные:'по-латыни',
  тушенные:'с пряностями', кованный:'железом', крашенные:'недавно', золочёнными:'нежным солнечным светом'
}
function spellingN(word:string,double:boolean){
  const base=(nBases as Record<string,string>)[word]
  if(word==='пряностями')return 'Существительное от «пряный». Суффикс -ость не добавляет второй н.'
  if(word==='противопоказаны')return 'Краткая форма от «противопоказанный» со значением запрета. Запомните «противопоказан, противопоказана, противопоказаны» с одной н.'
  if(!double){
    if(/^(ломано|бешено)$/.test(word))return 'Наречие сохраняет одну н исходного прилагательного «'+(word==='ломано'?'ломаный':'бешеный')+'».'
    if(/^(истины|поистине)$/.test(word))return 'Сверьте со словом «истина». В основе одна н, ещё один суффикс -н- не добавляется.'
    if(/^(гостиная|гостиной|гостиниц)/.test(word))return 'Сравните «гость — гостиный — гостиная, гостиница». В суффиксе -ин- одна н.'
    if(/^(ранее|заранее)$/.test(word))return 'Запомните написание «ранее» и «заранее» с одной н. Сравните с прилагательным «ранний».'
    if(/^тружен/.test(word))return 'Запомните ряд «труд — труженик — труженица». В существительном пишется одна н.'
    if(/^(приданого|посажёному)/.test(word))return 'Устойчивое написание с одной н. Сравните «приданое невесты», «посажёный отец» и «посаженное дерево».'
    if(/^(кожан|ржан|песчан)/.test(word))return 'Прилагательное образовано от существительного с помощью суффикса -ан-. В этом суффиксе одна н.'
    if(/^(глинян|маслян|серебрян|ветрян|ледян|шерстян|водян|полотнян|берестян|костян|жестян)/.test(word))
      return 'В суффиксе прилагательного -ян- одна н. Исключения с двумя н — «стеклянный», «оловянный», «деревянный».'
    if(/^(комарин|лошадин|павлин)/.test(word))return 'Признак связан с названием животного. В суффиксе -ин- одна н.'
    if(/^(воронь|свин|прян|бешен|смышлён)/.test(word))return 'Запомните исходную форму «'+(word.startsWith('ворон')?'вороний':word.startsWith('свин')?'свиной':word.startsWith('прян')?'пряный':word.startsWith('беш')?'бешеный':'смышлёный')+'» с одной н. При изменении окончания написание сохраняется.'
    if(/^кован/.test(word))return 'В «кованый» сочетание -ов- входит в корень. Здесь назван признак предмета. Сравните с причастием «кованный мастером».'
    if(/н[аоы]$/.test(word))return 'От глагола «'+base+'». Краткое страдательное причастие обозначает результат действия. Восстановите действие вопросом «что сделали?». В краткой форме пишем одну н.'
    return 'От глагола несовершенного вида «'+base+'». У глагола нет приставки, у определения нет зависимых слов со значением действия. В таком отглагольном прилагательном одна н. Частица не и первая часть сложного слова этого не меняют.'
  }
  if(/^ранн/.test(word))return 'Запомните «ранний» с нн. При склонении меняется только окончание. Сравните «рано» с одной н.'
  if(/^длинн(ющ|оног)/.test(word))return 'От «длинный» (длина + суффикс -н-). В производном слове сохраняются обе н.'
  if(word==='безжизненной')return 'Жизнь → безжизненный. Приставка без- и суффикс -енн- образуют прилагательное со значением отсутствия жизни. В суффиксе две н.'
  if(word==='изнеможённый')return 'Запомните полную форму «изнеможённый» со значением «крайне утомлённый». В сочетании -ённ- пишутся две н.'
  if(word==='постороннее')return 'Как в «сторона → сторонний», основа на н сочетается с суффиксом -н-. В форме среднего рода нн сохраняется.'
  if(word==='довоенных')return 'До войны → довоенный. Сравните «война — военный». Основа на н и суффикс -н- дают нн.'
  if(word==='пламенная')return 'Пламя → пламени → пламенный. К основе пламен- добавляем -н-, на стыке две н.'
  if(word==='пустынны')return 'Пустыня → пустынный. В кратком прилагательном во множественном числе сохраняются обе н полной формы.'
  if(participleClues[word])return 'Зависимое слово или сочетание «'+participleClues[word]+'» уточняет действие. Это полное причастие, поэтому пишем нн.'
  if(/^(стеклянн|оловянн|деревянн)/.test(word))return 'Исключение из правила о суффиксе -ян-. Запомните три материала — стекло, олово и дерево.'
  if(word==='именно')return 'Словарное написание частицы «именно» — с двумя н.'
  if(word==='генно')return 'Первая часть сложного слова образована от «генный». Две н сохраняются.'
  if(/^колонн/.test(word))return 'В корне существительного «колонна» две н. При изменении падежа меняется только окончание.'
  if(/^(бесприданниц|подоконник|племянник|родственник)/.test(word))return 'На стыке основы на н и суффикса -ник- или -ниц- пишутся две н. Сравните «окно — подоконник».'
  if(/нност/.test(word))return 'В исходном слове «'+base+'» две н. Суффикс -ость образует существительное и сохраняет обе н.'
  if(/^(длинн|сонн|истинн|старинн|туманн|каменн|осенн|весенн|пустынн|лунн|барабанн|чугунн|ценн|глубинн|белокочанн|суконн|современн|диковинн|оконн|конн|коренн|иностранн|ранн)/.test(word))
    return 'Основа оканчивается на н. При добавлении суффикса -н- получается нн. Сравните «длина — длинный».'
  if(/^(невиданн|нежданн|отчаянн|смиренн|медленн|немедленн|подлинн)/.test(word))return 'Запомните эту форму с двумя н. В производных наречиях число н сохраняется.'
  if(/нно$/.test(word))return 'Исходная полная форма — «'+base+'». В производном слове на -о сохраняются обе н.'
  if(/(?:ованн|ёванн|еванн|ированн)/.test(word))return 'В полной форме на -ованный, -ёванный или -еванный пишется нн. Сравните «организованный — организован».'
  if(/онн/.test(word))return 'Найдите суффикс -онн- в полной форме прилагательного. Обе н сохраняются и в краткой форме женского рода.'
  if(/ственн|^(письменн|утренн|обыкновенн|необыкновенн|внутренн|промышленн|вдохновенн|бесчисленн|пламенн|клюквенн|особенн|блаженн|почтенн|отменн|довоенн|посторонн)/.test(word))
    return 'В прилагательном пишем сочетание «'+(word.includes('ственн')?'ственн':word.includes('венн')?'венн':'енн')+'» с двумя н, как в «утренний», «общественный». При склонении меняется только окончание.'
  return 'Исходный глагол «'+base+'» отвечает на вопрос «что сделать?» (совершенный вид). В полной форме пишем нн, в том числе при переходе причастия в прилагательное.'
}
