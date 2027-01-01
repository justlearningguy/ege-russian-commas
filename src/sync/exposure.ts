import {useEffect,useRef} from 'react'
import {appendCheck} from './archive'
import {release} from '../engine/provenance'

// Record the displayed fragment, even when the learner leaves before submitting.
export function useExposure(profile:string,id:string|undefined,active:boolean,format:string){
  const previous=useRef('')
  useEffect(()=>{
    if(!active||!id){previous.current='';return}
    const key=profile+'|'+id
    if(previous.current===key)return
    previous.current=key
    appendCheck(profile,{kind:'exposure',format,id,...release})
  },[profile,id,active,format])
}

export function useSkillContact(profile:string,active:boolean,topic?:string,word?:string,pos?:number){
  useEffect(()=>{
    if(active)appendCheck(profile,{kind:'skillShown',topic,word,pos,...release})
  },[profile,active,topic,word,pos])
}
