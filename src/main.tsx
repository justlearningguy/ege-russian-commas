import {prepareArchive} from './sync/archive'
import './install'
import {Loading} from './components/Loading'
import { lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/onest'
import './style.css'
import { AuthGate } from './auth/AuthGate'

const App = lazy(() => import('./App'))
try {
  document.documentElement.dataset.theme = localStorage.getItem('zap.theme') === 'true' ? 'night' : 'day'
} catch { /* Use the default theme if storage is disabled. */ }

const root=createRoot(document.getElementById('root')!)
root.render(<Loading>Открываем локальный архив…</Loading>)
void prepareArchive().then(()=>root.render(
  <AuthGate>{(email,userId,scope) => (
    <Suspense fallback={<Loading>Загружаем тренажёр…</Loading>}>
      <App key={userId ?? email} email={email} userId={userId} scope={scope} />
    </Suspense>
  )}</AuthGate>
))

window.addEventListener('pointerdown',()=>{
  delete document.documentElement.dataset.keyboard
},true)
window.addEventListener('keydown',e=>{
  if(!e.altKey&&!e.ctrlKey&&!e.metaKey&&['Tab','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key))
    document.documentElement.dataset.keyboard='true'
},true)
