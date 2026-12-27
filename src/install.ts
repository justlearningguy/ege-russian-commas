interface InstallPrompt extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{outcome:'accepted'|'dismissed'}>
}

let prompt: InstallPrompt | undefined
const changes = new EventTarget()
function update(value?:InstallPrompt) {
  prompt=value
  changes.dispatchEvent(new Event('change'))
}
export function subscribe(fn:()=>void) {
  changes.addEventListener('change',fn)
  return ()=>changes.removeEventListener('change',fn)
}
export const availablePrompt=()=>prompt
export async function install() {
  const current=prompt
  if (!current) return
  await current.prompt()
  await current.userChoice
  if (prompt===current) update()
}
window.addEventListener('beforeinstallprompt', event=>{
  event.preventDefault()
  update(event as InstallPrompt)
})
window.addEventListener('appinstalled',()=>update())
if(import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(()=>{/* The regular site still works. */})
}
