import {useState} from 'react'
export function Zoom({src,name}:{src:string,name:string}){
 const [scale,set]=useState(1)
 return <div className="sf-zoom" onClick={e=>e.stopPropagation()}>
 <div className="sf-scroll"><img src={src} alt={'Ampliação de '+name} style={{width:scale*100+'%',height:scale*100+'%'}} onClick={()=>set(scale===1?2:1)}/></div>
 <div><button aria-label="Diminuir zoom" disabled={scale===1} onClick={()=>set(scale-.5)}>−</button> {scale*100}% <button aria-label="Aumentar zoom" disabled={scale===3} onClick={()=>set(scale+.5)}>+</button></div>
 </div>
}
