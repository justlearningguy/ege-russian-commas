import {useState} from 'react'
import {vibrationEnabled,vibrationKey} from '../engine/haptics'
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
  sync?: () => Promise<void>
  status: string
  night: boolean
  toggle: () => void
  progress: Progress
  commit: (p: Progress) => void
  current?: Exercise
  size: number
  sources: () => void
}

export function Settings({sync,status,night, toggle, progress, commit, current, size, sources}: Props) {
  const [vibration,setVibration]=useState(vibrationEnabled)
  return (
    <div className="stack">
      <section className="sheet block preferences">
        <button className="setting" role="switch" aria-checked={night} onClick={toggle}>
          {night ? <Moon /> : <Sun />}
          <span>Тёмная тема</span>
          <i aria-hidden="true" />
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
      {current && (
        <section className="sheet block current-source">
          <small>Текущее задание №{current.taskNumber}</small>
          <h2>{keyTitle[current.key]}</h2>
          <SourceNote q={current} />
        </section>
      )}
      <section className="sheet block">
        <h2>Перенос прогресса</h2>
        <p>
          {sync ? 'История, закладки и пропуски синхронизируются с аккаунтом. Загруженные задания остаются в браузере.' : 'История и закладки хранятся в этом браузере.'} При импорте новые попытки добавляются к существующим
          без повторов.
        </p>
        <div className="buttons">
          <button className="secondary" onClick={() => download({history:progress.history,saved:progress.saved}, 'RusEGE-progress')}>
            <Download />
            Экспорт JSON
          </button>
          <UploadFile
            label="Импорт JSON"
            load={(s) => {
              const p = mergeProgress(progress, JSON.parse(s))
              commit(p)
              return 'Добавлено попыток — ' + (p.history.length - progress.history.length)
            }}
          />
        </div>
      </section>
    </div>
  )
}
