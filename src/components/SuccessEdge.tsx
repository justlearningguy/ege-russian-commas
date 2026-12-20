import {useLayoutEffect, useRef} from 'react'

// A continuous stroke on either side of the midpoint rounds both corners
// at the same speed. Measuring the actual card avoids stretching the radius.
export function SuccessEdge() {
  const ref = useRef<SVGSVGElement>(null)
  useLayoutEffect(()=>{
    const svg = ref.current!
    function resize() {
      const w = svg.clientWidth
      const r = parseFloat(getComputedStyle(svg.closest('article')!).borderRadius) || 20
      for (const [i,path] of Array.from(svg.children).entries()) {
        const dir = i ? 1 : -1
        path.setAttribute('d',`M ${w/2-dir} 1 h ${dir*(w/2-r+1)} q ${dir*(r-1)} 0 ${dir*(r-1)} ${r-1} V ${svg.clientHeight}`)
      }
    }
    resize()
    const observer=new ResizeObserver(resize)
    observer.observe(svg)
    return ()=>observer.disconnect()
  },[])
  return <svg className="success-edge" ref={ref} aria-hidden="true">
    <path pathLength="1"/><path pathLength="1"/>
  </svg>
}
