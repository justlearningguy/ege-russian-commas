export function isSkipGesture(dx:number, dy:number, width:number) {
  const threshold = Math.max(64, Math.min(115,width * .22))
  return -dx >= threshold && -dx > Math.abs(dy)*1.8
}
