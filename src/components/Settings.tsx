import {progressExport} from '../engine/analysis'
import {readChecks,importChecks} from '../sync/archive'
import {Timer} from 'lucide-react'
import {classifications,type Labels} from '../engine/reflection'
import {read} from '../engine/storage'
import {GeminiSettings} from './Gemini'
import {Info,X} from 'lucide-react'
import {useRef,useState} from 'react'
import {vibrationEnabled,vibrationKey} from '../engine/haptics'
import { InstallApp } from "./InstallApp"
import { Vibrate, Database, Download, Moon, Sun, ChevronRight } from 'lucide-react'
import { type Exercise, type Progress, plural } from '../engine/model'
import { download, mergeProgress, write } from '../engine/storage'
import { UploadFile, SourceNote } from './Sources'

const keyTitle = {
  reshu: 'Ключ РЕШУ ЕГЭ',
  wordlist: 'Орфоэпический словник',
  school: 'Ключ Школково',
  official: 'Ключ ФИПИ',
  text: 'Упражнение по тексту ФИПИ',
  pending: 'Ответ требует сверки',
}

interface Props {
  storage:string
  syncedAt:number|null
  legacy:boolean
  toggleLegacy:()=>void
  minEnabled:boolean
  toggleMin:()=>void
  sync?: () => Promise<void>
  status: string
  night: boolean
  toggle: () => void
  progress: Progress
  commit: (p: Progress) => void
  size: number
  sources: () => void
}

export function Settings({storage,syncedAt,legacy,toggleLegacy,minEnabled,toggleMin,sync,status,night, toggle, progress, commit, size, sources}: Props) {
  const [vibration,setVibration]=useState(vibrationEnabled)
  return (
    <div className="stack">
      <section className="sheet block preferences">
        <button className="setting" role="switch" aria-checked={night} onClick={toggle}>
          {night ? <Moon /> : <Sun />}
          <span>Тёмная тема</span>
          <i aria-hidden="true" />
        </button>
        <InstallApp/>
        <button className="setting" role="switch" aria-checked={legacy} onClick={toggleLegacy}>
          <Info/><span>Прежняя лента «Авто»<small>На этом устройстве. Ответы и прогресс сохранятся.</small></span><i aria-hidden="true"/>
        </button>
        <button className="setting" role="switch" aria-checked={minEnabled} onClick={toggleMin}>
          <Timer/><span>Минимальное время решения<small>При устойчивых трудностях время зависит от вашего темпа и недавних ответов.</small></span><i aria-hidden="true"/>
        </button>
        <button className="setting" role="switch" aria-checked={vibration} onClick={()=>{
          if(write(vibrationKey,!vibration))setVibration(!vibration)
        }}>
          <Vibrate/><span>Вибрация при верном ответе<small>На устройствах с поддержкой вибрации</small></span><i aria-hidden="true"/>
        </button>
        <button className="setting" onClick={sources}>
          <Database />
          <span>Источники и база · 2026–2027
            <small>{plural(size, ['упражнение','упражнения','упражнений'])}</small>
          </span>
          <ChevronRight />
        </button>
      </section>
      {sync && <section className="sheet block">
        <h2>Синхронизация</h2>
        <p role="status">{status}</p>
        <div className="buttons"><button className="secondary" disabled={status === 'Синхронизация…'}
          onClick={() => void sync()}>Синхронизировать сейчас</button></div>
      </section>}
      <GeminiSettings/>
      <section className="sheet block">
        <h2>Перенос прогресса</h2>
        <p>
          {sync ? 'История и закладки синхронизируются с аккаунтом. Загруженные задания остаются в браузере.' : 'История и закладки хранятся в этом браузере.'} При импорте новые попытки добавляются к существующим
          без повторов. В JSON входят введённые ответы и исправления этого профиля.
        </p>
        <div className="buttons">
          <button className="secondary" onClick={async () => {
            const checks=(await readChecks(storage)).map(({uid,date,detail})=>({uid,date,detail}))
            download(progressExport(progress,checks,read(storage+'.causes',{}),syncedAt), 'RusEGE-progress')
          }}>
            <Download />
            Экспорт JSON
          </button>
          <UploadFile
            label="Импорт JSON"
            load={async (s) => {
              const imported=JSON.parse(s)
              const p = mergeProgress(progress, imported)
              await importChecks(storage,imported.checks)
              const key=storage+'.causes'
              if(imported.causes&&!write(key,classifications(p.history,imported.causes,read<Labels>(key,{}))))
                throw Error('Не удалось сохранить метки на устройстве.')
              commit(p)
              return 'Добавлено попыток — ' + (p.history.length - progress.history.length)
            }}
          />
        </div>
      </section>
    </div>
  )
}

export function TaskInfo({q,why}:{q:Exercise;why?:()=>string}){
  const ref=useRef<HTMLDialogElement>(null)
  const [reason,setReason]=useState('')
  return <>
    <button className="icon" aria-label="Информация о задании" onClick={()=>{
      setReason(why?.()??'')
      ref.current?.showModal()
    }}><Info/></button>
    <dialog className="current-source" aria-label="Информация о задании" ref={ref}
      onKeyDown={e=>e.stopPropagation()} onClick={e=>{if(e.target===ref.current)ref.current.close()}}>
      <button className="icon" aria-label="Закрыть" onClick={()=>ref.current?.close()}><X/></button>
      <small>Текущее задание №{q.taskNumber}</small>
      <h2>{keyTitle[q.key]}</h2>
      <SourceNote q={q}/>
      {reason&&<><h3>Почему это задание</h3><p>{reason}</p></>}
    </dialog>
  </>
}
