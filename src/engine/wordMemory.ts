import spellings from '../data/spelling14.json' with {type:'json'}
import type {Exercise} from './model.ts'

// Uppercase marks the exact gap, not stress. Use a conservative list: the
// fallback explanation in fillReview also suggests consulting a dictionary.
const dictionary=new Set(`
Аккомпанемент авАнгард авАнтюра акАдемический акАдемия аквАрельный алЮминий аннОтация
апЕлляция апЕльсин аплОдировать арИстократ арИфметический аристОкрат асфАльтированный
бАгровый бАгряное бАгряный бАлерина бАлкон бАстион бАтарея бАхрома бЕнзин бЕрлога
бЕрёзовый бЕседа бОрдовый бЮллетень барЕльеф блОкада вЕлосипед вЕстибюль вЕтеранский
вИнегрет вИртуозное вОкзал велосИпед вентИлятор вермИшель ветерИнар винЕгрет
гАлерея гАрмония гАрнизон гЕрбарий гИгиена гИена гИпотеза гИрлянда гОвядина
гОризонт гОризонтальный габАриты гардЕроб гигИенический горИзонт горИзонтальный
грИмаса губЕрнатор дЕбаты дЕвиз дИагноз дИвизион дИвизия дИректор дИрижировать
дИрижёр дИстанционный дОкумент дезЕртир делЕгация делИкатес детЕктив диапАзон
жАкет жЕле жЕтон иждИвенец иллЮзионист имИтация инИциативный инжЕнер иницИалы
иницИатива иницИативный интЕллект интЕллектуальный интЕллигент интеллИгент
интеллИгентный интеллИгенция кАблук кАвалерия кАлач кАморка кАмпания кАндидат
кАнонада кАраси кАрдинальные кАрдинальный кАрикатура кАртон кАсатка кАстрюля
кОллекционный кОмедия кОмендант кОмпания кОмпонент кОмфорт кОндуктор кОнсьерж
кОраллы кОрифей контИнент корИфей лАдонь лЕлеять лИнгвистический лОпата мЕнталитет
мЕридиан мИнистерство мИраж мОзаичный мОтив макулАтура обАяние обАятельный
обОняние обОнятельные одЕколон орИентация орИентир орхИдея офИцер пАлисадник
пАнорамный пАркет пЕрила пЕриод пЕриодически пЕриодический пОртрет палИсадник
парАдокс прЕзидент прИоритет прецЕдент приОритет привИлегированный привИлегия
приорИтет рЕванш рЕгламент рЕзиденция рЕзонанс рЕферат рЕформа рЕцензия рЯбина
рестАврация сАпог сАрафан сЕзон сИреневый сИрень сОлдат сОнет сертИфикат
спАртакиада спИраль стЕллаж стИпендия стадИон сумАтоха тАрелка трАмплин трЕвога
унИвермаг унИверситет фАнтазия фАнтастический фИалка фИлиал фИнансист фИолетовый
фОнарь фОнтан филАрмония хАлат хАмелеон хрИзантема цЕллофан цЕремония
шЕдевр эксперИмент экстрЕмальный энцИклопедия
`.trim().split(/\s+/))

type Field={prompt:string;word:string;pos:number;expected:string;context:string;dictionary:boolean}
const cache=new WeakMap<Exercise,{body?:string;rows:Field[][]}>()
const choices=['слитно','раздельно','через дефис']
export function noteChoices(n:number){
  return n===15?['н','нн']:n===14?choices:n===13?choices.slice(0,2):[]
}
const clean=(s:string)=>s.toLowerCase().replaceAll('́','')
function fields(q:Exercise){
  const p=q.paper,n=q.taskNumber
  if(!p||n<9||n>15)return []
  const selected=(i:number)=>p.keys[0].includes(String(i+1))
  if(n===15){
    const expected=(digit:string)=>selected(+digit-1)===p.ask.includes('НН')?'нн':'н'
    const context=p.body!.replace(/\((\d)\)/g,(_,d)=>expected(d))
    return Array.from(p.body!.matchAll(/([а-яё]*)\((\d)\)([а-яё]*)/gi),([prompt,left,d,right])=>{
      const value=expected(d)
      return [{prompt,word:clean(left+value+right),pos:left.length,expected:value,context,dictionary:false}]
    })
  }
  return p.opts!.map((text,i)=>{
    const row:Field[]=[]
    let context:string
    if(p.fill){
      const source=text.replaceAll('á','а́').replaceAll('é','е́').replaceAll('ó','о́')
      const letters=p.fill[i]
      context=source.replace(/([а-яё́-]*)\.{2,}([а-яё́-]*)/gi,(prompt,left,right)=>{
        const expected=letters[row.length], value=expected==='·'?'':expected
        const word=clean(left+value+right),pos=clean(left).length
        const known=n===9&&dictionary.has(clean(left)+value.toUpperCase()+clean(right))
        row.push({prompt,word,pos,expected,context:'',dictionary:known})
        return left+value+right
      }).replaceAll('́','')
    }else{
      // In task 14 a rejected row may have one correct spelling. Use the
      // two independent keys in print order, never the verdict for the row.
      const ways=n===14?(spellings as Record<string,string>)[q.catalog!].slice(2*i,2*i+2)
        :selected(i)===p.ask.includes('СЛИТНО')?'j':'s'
      const source=text.replace(/\((НЕ|ПО|НА|ОТ|В)\) (?=[А-ЯЁ]{3,})/g,'($1)')
      context=source.replace(/[А-ЯЁ]*(?:\([А-ЯЁ]+\)[А-ЯЁ]*)+(?:-ТОВАРИЩЕСКИ| ЧЕМ| ИНОЙ)?/g,(prompt,offset)=>{
        const way=ways[row.length]
        const parts=prompt.toLowerCase().split(/[()]+/).filter(Boolean)
        const word=parts.join(way==='s'?' ':way==='d'?'-':'')
        const expected=choices['jsd'.indexOf(way)]
        row.push({prompt,word,pos:parts[0].length,expected,context:'',dictionary:false})
        if(prompt==='(ВОСТОЧНО)ЕВРОПЕЙСКОЙ')return 'Восточно-Европейской'
        return offset===0?word[0].toUpperCase()+word.slice(1):word
      })
    }
    for(const field of row)field.context=context
    return row
  })
}

export function noteRows(q:Exercise){
  // preparePassages replaces the preview of a long task 15 in place.
  const cached=cache.get(q),body=q.paper?.body
  if(cached&&cached.body===body)return cached.rows
  const rows=fields(q)
  cache.set(q,{body,rows})
  return rows
}

export function normalizeNote(n:number,raw=''){
  const value=raw.trim().toLowerCase()
  if(n===10||n===11){
    if(['·','-','—'].includes(value))return '·'
  }
  return (n<=12?/^[а-яё]$/.test(value):noteChoices(n).includes(value))?value:''
}

export function needsNotes(q:Exercise,notes:string[]){
  return noteRows(q).flat().some((_,i)=>!normalizeNote(q.taskNumber,notes[i]))
}

export function wordResults(q:Exercise,notes:string[]){
  if(!notes.length)return []
  return noteRows(q).flat().flatMap(({word,pos,expected,dictionary,context},i)=>{
    const entered=normalizeNote(q.taskNumber,notes[i])
    return entered?[{word,pos,expected,dictionary,context,entered,correct:entered===expected}]:[]
  })
}

export function updatedNotes(n:number,notes:string[],index:number,value:string){
  const next=notes.slice()
  while(next.length<=index)next.push('')
  next[index]=normalizeNote(n,value)
  return next
}
