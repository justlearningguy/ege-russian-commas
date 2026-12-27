import {Feather} from 'lucide-react'

export function Loading({children}:{children:string}) {
  return <div className="auth-loading" role="status">
    <Feather aria-hidden="true"/>
    <strong>RusEGE</strong>
    <span>{children}</span>
  </div>
}
