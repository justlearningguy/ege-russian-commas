export const keyCode=(hash:string)=>/^#gemini=([0-9A-F]{16})$/.exec(hash)?.[1]
export function keyLink(page:string,code:string){
  if(!/^[0-9A-F]{16}$/.test(code))throw Error('Неверный код переноса')
  const url=new URL(page)
  url.search=''
  url.hash='gemini='+code
  return url.href
}
