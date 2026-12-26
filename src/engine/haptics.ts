export const vibrationKey='zap.vibration'
export function vibrationEnabled(){
  try{return localStorage.getItem(vibrationKey)!=='false'}catch{return true}
}
export function correctPulse(correct:boolean){
  if(!correct||!vibrationEnabled())return
  try{navigator.vibrate?.(10)}catch{/* Optional on WebView and unsupported browsers. */}
}
