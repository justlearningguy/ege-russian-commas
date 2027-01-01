/// <reference types="vite/client" />
declare const __BUILD_ID__:string
declare const __BANK_ID__:string
declare const __DEV_SERVER__: boolean
declare module 'hyphen/ru' {
  export function hyphenateSync(text:string):string
}
declare module '*?passages' {
  const passages:string[]
  export default passages
}
