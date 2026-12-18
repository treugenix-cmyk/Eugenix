import type {ReactNode} from "react";
import type {SetLanguage} from "../lib/card-sets";

export function ExerciseIcon({kind}:{kind:"lesson"|"test"|"dialogue"}) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {kind==="lesson" ? <><path d="M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M12 3v3m0 12v3M3 12h3m12 0h3"/><text x="12" y="16" textAnchor="middle" fill="currentColor" stroke="none" fontSize="12">字</text></>
      : kind==="test" ? <><path d="M16 20H5V4h3m8 0h3v7M8 3h8v3H8zM7 10l1 1 2-2m-3 6 1 1 2-2m3-4h3m-3 5h1m1 5 1-3 5-5 2 2-5 5z"/></>
      : <><path d="M3 3h13v9H8l-4 3v-3H3zM18 7h3v10h-2v3l-4-3h-5v-3M7 8h.1m3 0h.1m3 0h.1m3 6h.1m3 0h.1"/></>}
  </svg>;
}

export function BookHeading({language,onLanguage,title,children}:{language:SetLanguage;onLanguage:(language:SetLanguage)=>void;title:string;children?:ReactNode}) {
  return <div className="book-heading">
    {(["en","zh"] as const).map(value=><button type="button" className="icon book-language" key={value}
      aria-label={value==="en" ? "Английский" : "Китайский"} aria-pressed={language===value} onClick={()=>onLanguage(value)}>
      <svg width="26" height="23" viewBox="0 0 28 24" fill="none" stroke="currentColor" aria-hidden="true">
        <path d="M14 5C10 2 6 2 2 4v15c4-2 8-2 12 1 4-3 8-3 12-1V4c-4-2-8-2-12 1zM14 5v15"/>
        {value==="en" ? <><text x="8" y="14">E</text><text x="20" y="14">N</text></>
          : <text x="14" y="14" style={{paintOrder:"stroke",stroke:"var(--surface)",strokeWidth:3}}>典</text>}
      </svg>
    </button>)}
    <h1>{title}</h1>{children}
  </div>;
}
