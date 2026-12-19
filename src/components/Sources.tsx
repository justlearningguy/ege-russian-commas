import { useState } from 'react'
import { ExternalLink, Download, Upload, FileJson } from 'lucide-react'
import { type Exercise, plural } from '../engine/model'
import { base, download, parsePool } from '../engine/storage'
import collection from '../data/collection-2026.json'
import { rules } from '../rules'

const demo = 'https://fipi.ru/ege/demoversii-specifikacii-kodifikatory'
const open = 'https://fipi.ru/ege/otkrytyy-bank-zadaniy-ege/otkrytyye-varianty-kim-ege'
const nav = 'https://doc.fipi.ru/navigator-podgotovki/navigator-ege/2026/ru-6-punktuacija.pdf'
const bank = 'https://ege.fipi.ru/bank/index.php?proj=AF0ED3F2557F8FFC4C06F80B6803FD26'
const links = [
  [demo, 'Демоверсии, спецификации и кодификаторы ЕГЭ'],
  [
    'https://doc.fipi.ru/ege/demoversii-specifikacii-kodifikatory/2027/Izmeneniya_KIM_EGE_2027.pdf',
    'Изменения в КИМ 2027 года',
  ],
  [nav, 'Навигатор ФИПИ 2026 · Пунктуация'],
  [
    'https://doc.fipi.ru/ege/analiticheskie-i-metodicheskie-materialy/2026/ru_mr_2026.pdf',
    'Методические рекомендации 2026',
  ],
  [open, 'Открытый вариант 2026'],
  [bank, 'Открытый банк заданий ЕГЭ'],
]
export function SourceNote({ q }: { q: Exercise }) {
  return (
    <div className="source-note">
      <a
        target="_blank"
        rel="noreferrer"
        href={
          q.fipiId
            ? bank
            : q.origin === 'method26'
              ? links[3][0] + '#page=' + (q.reference.match(/с\. (\d+)/)?.[1] ?? 37)
              : q.origin === 'open26'
                ? open
                : q.origin === 'navigator'
                  ? nav
                  : demo
        }
      >
        {q.reference}
        {q.fipiId ? ' · ' + q.fipiId : ''} <ExternalLink />
      </a>
      <span>
        {q.key === 'official'
          ? 'Сверено с ответом ФИПИ'
          : q.key === 'text'
            ? 'Упражнение по исходному тексту'
            : 'Ответ требует сверки с ФИПИ'}
      </span>
    </div>
  )
}
export function UploadFile({
  label,
  load,
  csv = false,
}: {
  label: string
  load: (s: string, csv: boolean) => string
  csv?: boolean
}) {
  const [status, setStatus] = useState('')
  return (
    <div className="upload">
      <label className="secondary">
        <Upload />
        {label}
        <input
          type="file"
          aria-label={label}
          accept={csv ? '.csv,.json' : '.json'}
          onChange={async (e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (!file) return
            try {
              if (file.size > 10 * 1024 * 1024) throw Error('Максимальный размер файла — 10 МБ.')
              setStatus(
                load((await file.text()).replace(/^\uFEFF/, ''), file.name.toLowerCase().endsWith('.csv')),
              )
            } catch (error) {
              setStatus(
                error instanceof SyntaxError
                  ? 'Не удалось прочитать JSON. Проверьте формат файла.'
                  : (error as Error).message,
              )
            }
          }}
        />
      </label>
      {status && <span role="status">{status}</span>}
    </div>
  )
}
export function Sources({
  extra,
  commit,
  practice,
}: {
  practice: () => void
  extra: Exercise[]
  commit: (next: Exercise[]) => void
}) {
  const [collectionError, setCollectionError] = useState('')
  const missing = collection.filter(row => !extra.some(q => q.fipiId === row.fipiId))
  const template = base.find((q) => q.id === 'CE8DFD')!
  const official = base.filter((q) => q.key === 'official').length
  const texts = base.filter((q) => q.key === 'text').length
  return (
    <div className="stack">
      <section className="sheet block">
        <h2>Стартовый набор</h2>
        <p>
          {plural(base.length)} по материалам ФИПИ. Полная выгрузка банка не подключена. Данные охватывают
          2026/27 учебный год. В КИМ 2027 года по русскому языку изменений нет.
        </p>
        <ul className="notes">
          <li>
            <b>{official}</b> — ответы сверены по PDF-копиям демоверсий 2026 и 2027 годов и методическим
            рекомендациям 2026 года.
          </li>
          <li>
            <b>{texts}</b> — упражнения на расстановку запятых по текстам демоверсий и примерам навигатора.
            Проверка по пунктуации исходного текста.
          </li>
          <li>
            <b>{base.length - official - texts}</b> — открытый вариант и задания банка по идентификаторам из
            навигатора (с. 7–8). Формулировки получены через копии материалов. Эти ответы разобраны по
            правилам и требуют сверки с официальным ключом.
          </li>
        </ul>
        <p>
          У каждого разбора указан источник. Номера банка приведены только для записей с известным ID.
          Краткие объяснения и варианты с ошибками составлены для тренировки на примерах ФИПИ.
        </p>
        <h3>Как проверяется ответ</h3>
        <p>
          На экзамене за каждый номер 16–21 дают 1 балл за полное совпадение с эталоном, порядок цифр не
          важен. «Микс ЕГЭ» использует ключи демоверсий и методических рекомендаций. В свободной тренировке
          учитываются все промежутки между словами, включая лишние запятые вне позиций КИМ. Если запятые не
          нужны, нажмите «Проверить» без отметок.
        </p>
        <div className="resource-links">
          {links.map(([url, t]) => (
            <a key={url} href={url} target="_blank" rel="noreferrer">
              {t}
              <ExternalLink />
            </a>
          ))}
        </div>
      </section>
      <section className="sheet block">
        <h2>Дополнительная подборка 2026</h2>
        <p>В копии подборки открытого банка 30 заданий. №19 (976C68) и №20 (93FA1F)
          совпадают с демоверсией 2027, включая позиции и ответы. Они уже есть в тренажёре.</p>
        <p>Для остальных 28 заданий тексты, ID и ответы взяты из копии и требуют сверки
          с ФИПИ. Можно добавить их в локальную коллекцию. Они учитываются в статистике,
          но исключены из микса. Уже загруженные ID сохранятся.</p>
        <div className="buttons">
          {missing.length ? <button className="secondary" onClick={() => {
            try {
              setCollectionError('')
              commit([...extra,
            ...parsePool(JSON.stringify(missing)).map(q => ({...q, reference:'Подборка 2026 · копия'}))
              ])
            } catch (error) {
              setCollectionError((error as Error).message)
            }
          }}>Добавить локально · {missing.length}</button> :
          <button className="secondary" onClick={practice}>Решать загруженные</button>}
          <a className="link" href="https://4ege.ru/russkiy/80873-zadanija-1621-ege-2026-v-otkrytom-banke-fipi.html" target="_blank" rel="noreferrer">Копия подборки <ExternalLink /></a>
        </div>
        {collectionError && <p role="alert">{collectionError}</p>}
      </section>
      <section className="sheet block">
        <h2>Импорт заданий ФИПИ</h2>
        <p>
          Подготовьте выгрузку с идентификаторами открытого банка в формате JSON или CSV. Записи с тем же ID
          обновляются только в локальной коллекции. Исходный набор остаётся неизменным. Импортированные
          ответы помечаются как непроверенные.
        </p>
        <p>
          В локальной коллекции — {plural(extra.length)}. Импортированные задания доступны в режиме по
          номеру и по правилу.
        </p>
        <div className="buttons">
          {!!extra.length && (
            <button className="primary" onClick={practice}>
              Решать загруженные
            </button>
          )}
          <UploadFile
            label="Загрузить JSON или CSV"
            csv
            load={(s, csv) => {
              const incoming = parsePool(s, csv)
              const next = [...new Map([...extra, ...incoming].map((e) => [e.fipiId, e])).values()]
              commit(next)
              return 'Загружено или обновлено — ' + incoming.length
            }}
          />
          <button className="plain" onClick={() => download([template], 'fipi-example')}>
            <FileJson />
            Пример JSON
          </button>
        </div>
        <details>
          <summary>Формат файла и теги</summary>
          <p>
            В JSON нужен массив объектов. В CSV первая строка содержит имена полей, массивы и объекты
            записываются как JSON внутри ячеек. Размер до 10 МБ, не более 3000 записей за один импорт.
          </p>
          <p>
            Обязательны <code>source = "fipi"</code>, <code>examYear = "2026-2027"</code>,{' '}
            <code>taskNumber</code>, шестизначный шестнадцатеричный <code>fipiId</code>, массив{' '}
            <code>ruleTags</code>, <code>explanation</code> и <code>answers</code>.
          </p>
          <p>
            Для <code>sentence</code> удалите только проверяемые запятые. В массиве <code>answers</code>{' '}
            запишите номера слов перед запятыми, начиная с 1. Слова разделены пробелом. В{' '}
            <code>positions</code> можно перечислить все позиции КИМ. В <code>focus</code> можно сопоставить
            номера позиций тегам.
          </p>
          <p>
            Для №16 или №21 вместо текста укажите массив предложений <code>choices</code> и номера верных
            предложений в <code>answers</code>. В №21 поле <code>sign</code> принимает «тире», «запятая» или
            «двоеточие».
          </p>
          {rules.map((r) => (
            <div key={r.id}>
              №{r.task} · {r.title} — <code>{r.id}</code>
            </div>
          ))}
          <button
            className="link"
            onClick={() =>
              download(
                rules.map(({ task, id, title }) => ({ taskNumber: task, tag: id, title })),
                'rule-tags',
              )
            }
          >
            <Download />
            Скачать теги
          </button>
        </details>
      </section>
    </div>
  )
}
