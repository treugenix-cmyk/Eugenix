import {checkStroke,type Point} from "./hanzi";
import type {Region} from "./hanzi-structure";
const tips={count:"лишняя черта",order:"проверьте порядок черт",direction:"измените направление",shape:"сверьте форму и положение с образцом"};
export function review(paths:Point[][],model:Point[][],regions:readonly Region[]){
 const errors=paths.map((path,i)=>checkStroke(path,model,i));
 const notes=errors.flatMap((e,i)=>e?[`Черта ${i+1} — ${tips[e]}.`]:[]);
 if(paths.length<model.length)notes.unshift(`Не хватает черт — ${model.length-paths.length}.`);
 for(const part of regions){
  const bounds=(lines:Point[][])=>{
   const points=part.strokes.flatMap(i=>lines[i]??[]);
   return [0,1].map(axis=>{
    let min=Infinity,max=-Infinity;
    for(const p of points){min=Math.min(min,p[axis]);max=Math.max(max,p[axis])}
    return {size:max-min,center:(min+max)/2};
   });
  };
  if(!part.strokes.length||part.strokes.some(i=>!paths[i]?.length||!model[i]?.length))continue;
  const target=bounds(model);
  bounds(paths).forEach(({center,size},i)=>{
   const diff=center-target[i].center;
   if(Math.abs(diff)>80)notes.push(`${part.symbol} — сдвиньте ${i?(diff>0?"вниз":"вверх"):(diff>0?"влево":"вправо")}.`);
   if(Math.abs(size-target[i].size)>100)notes.push(`${part.symbol} — ${size>target[i].size?"уменьшите":"увеличьте"} ${i?"высоту":"ширину"}.`);
  });
 }
 return {errors,notes};
}
