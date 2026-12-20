import type { CSSProperties } from 'react'

const colors = ['#25ad80','#ac8df4','#ffb653','#578ef0','#f07d99']
export function Confetti() {
  return <div className="celebration" aria-hidden="true">
    {Array.from({length:44}, (_,i) => <i key={i} style={{
      left: (i%2 ? 80 : 20) + '%',
      background: colors[i%colors.length],
      '--dx': ((i*37)%57-8)*(i%2?-1:1)+'vw',
      '--dy': -(12+(i*17)%29)+'vh',
      '--turn': (i%2?-1:1)*(240+i*29)+'deg',
      animationDelay: (i*43)%180+'ms',
      animationDuration: 1150+(i*61)%550+'ms',
    } as CSSProperties}/>)}
  </div>
}
