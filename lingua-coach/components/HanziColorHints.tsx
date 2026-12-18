import {Gloss} from "./Gloss";
import type {CSSProperties} from "react";
import type {Region} from "../lib/hanzi-structure";

export function HanziColorHints({groups,onSelect,meaningOnly=false}:{
  groups:readonly (readonly Region[])[];
  meaningOnly?:boolean;
  onSelect?:(region:Region)=>void;
}) {
  if (!groups.some(group=>group.length)) return null;
  return <div className="hanzi-region-groups">
    {groups.map((group,index)=>group.length>0 && <div key={index} className="hanzi-region-group" data-position={index+1}>
      {groups.length>1 && <small>{index+1}</small>}
      {group.map(region=>{
        const label=meaningOnly ? <><span className="hanzi-component-space" aria-hidden="true"/>{region.meaning||<Gloss key={region.symbol} symbol={region.symbol}/>}</>
          : <><span lang="zh-Hans">{region.symbol}</span>{region.meaning ? ` · ${region.meaning}` : <Gloss key={region.symbol} symbol={region.symbol}/>}</>;
        const style={"--hanzi-component-color":region.color,"--hanzi-component-text":region.textColor,"--hanzi-component-text-dark":region.darkTextColor} as CSSProperties;
        return onSelect
          ? <button key={region.id} type="button" className="hanzi-component-chip" style={style} onClick={()=>onSelect(region)}>{label}</button>
          : <span key={region.id} className="hanzi-component-chip" style={style}>{label}</span>;
      })}
    </div>)}
  </div>;
}
