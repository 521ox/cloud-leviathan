import type { ReactNode } from 'react'

export function Crest(){
  return <svg className="crest" viewBox="0 0 100 104" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
    <defs><linearGradient id="brass" x1="0" x2=".32" y2="1"><stop stopColor="#fff0b2"/><stop offset=".48" stopColor="#f5c77b"/><stop offset="1" stopColor="#ae6937"/></linearGradient></defs>
    <path d="M50 9 84 28V69L50 95 16 69V28Z" fill="#0b2329dd" stroke="url(#brass)" strokeWidth="2.3"/>
    <path d="M50 14 80 31V67L50 89 20 67V31Z" strokeOpacity=".62"/>
    <circle cx="50" cy="48" r="25" strokeDasharray="1 4"/><circle cx="50" cy="48" r="21" opacity=".6"/>
    {[-1,1].map(s=><g key={s} transform={`translate(50 0) scale(${s} 1)`}>
      <path fill="url(#brass)" stroke="#493721" strokeWidth=".7" d="M1 80 4 63 22 54 40 48 30 58 16 62 32 60 19 69 11 68ZM4 59C12 52 19 50 33 47L48 30 31 36 23 45 33 26 15 37 10 49 13 31 6 39Z"/>
      <path d="M9 57 19 48 29 46M3 22 15 28M4 82 18 73"/>
      <path d="M7 51 17 45 11 55Z" fill="#87eddb" stroke="none"/>
    </g>)}
    <path d="M50 1L55 15 50 27 45 15ZM50 33 55 50 50 67 45 50ZM50 88 54 94 50 102 46 94Z" fill="url(#brass)" stroke="none"/>
  </svg>
}

const marks:Record<string,ReactNode>={
  deck:<><path d="M8 29H32M11 29V19L20 12 29 19V29M15 29V21H25V29M20 12V4L30 7 20 10M5 26H35L30 34H10Z"/><path d="M10 37H30M7 22H11M29 22H33"/></>,
  helm:<><circle cx="20" cy="20" r="11"/><circle cx="20" cy="20" r="4"/>{Array.from({length:8},(_,i)=><path key={i} d="M20 4V16M19 4H21" transform={`rotate(${45*i} 20 20)`}/>)}</>,
  build:<><path d="m4 13 16-8 16 8-16 8-16-8Zm0 7 16 8 16-8M4 27l16 8 16-8M12 9l16 8m0-8-16 8"/><path d="M20 21v14"/></>,
  gun:<><circle cx="20" cy="20" r="13"/><circle cx="20" cy="20" r="6" strokeDasharray="6 3.4"/><path d="M20 2v11M20 27v11M2 20h11M27 20h11"/><circle cx="20" cy="20" r="1.8" fill="currentColor"/></>,
  hook:<><circle cx="21" cy="7" r="4"/><path d="M20 11v13c0 7-9 7-10 1l4 1-8-11-1 11 3-2M22 11v13c0 7 9 7 10 1l-4 1 8-11 1 11-3-2M16 14h10M17 31l4 5 4-5"/></>,
  zip:<><path d="M4 17V7h9M27 33h9V23M8 30 30 8M18 8h12v12M5 37l16-16M5 25l10-10"/><circle cx="26" cy="28" r="3"/></>,
  heart:<path d="M20 34C11 26 2 21 5 12c2-6 10-8 15-1 6-7 14-5 15 2 2 8-6 15-15 21ZM6 19h8l3-6 5 13 3-7h10"/>,
  hull:<><path d="m20 4 14 5v10c0 8-6 13-14 17-8-4-14-9-14-17V9L20 4Z"/><path d="M20 10v19m-7-14 7-3 7 3"/></>,
  bolt:<path fill="currentColor" d="M23 3 8 23H19L16 37 32 15H21Z"/>,
  ore:<g strokeWidth="1.2" stroke="#ffe6b3"><path fill="#b66545" d="m5 26 4-12 14-7 9 5 4 13-9 8-14 1Z"/><path fill="#eead72" d="m9 14 14-7 9 5-11 6-8 4Z"/><path d="m13 22 8-4 8 5-2 10-14 1Zm16 1 3-11m-19 10-8 4m16-8 2-11"/></g>,
  steel:<g stroke="#daf3f0" strokeWidth="1.35"><path fill="#758c95" d="m3 24 3-8 20-8 10 4 1 8-21 12Z"/><path fill="#c6d5d9" d="m6 16 20-8 10 4-21 10Z"/><path d="m16 32-1-10"/></g>,
  plan:<g stroke="#96eced" strokeWidth="1.5"><path d="M8 7h22c7 0 6 7 1 7H12c1-4 0-7-4-7ZM8 7c-5 0-4 6-4 6l4 21h25l-3-20M13 21l6-4 6 4v6l-6 4-6-4Zm0 0 6 4 6-4m-6 4v6" fill="#296171"/></g>,
  settings:<><path d="m17 4 6 0 1 4 4 2 4-1 3 6-3 3v4l3 3-3 6-4-1-4 2-1 4h-6l-1-4-4-2-4 1-3-6 3-3v-4l-3-3 3-6 4 1 4-2Z"/><circle cx="20" cy="20" r="6"/></>,
  close:<path d="M8 8l24 24M8 32 32 8"/>,
  sun:<><circle cx="20" cy="20" r="8" fill="currentColor"/>{Array.from({length:8},(_,i)=><path key={i} d="M20 4v4" transform={`rotate(${45*i} 20 20)`}/>)}</>,
  turbine:<><circle cx="20" cy="17" r="3"/><path d="M18 20l-3 16h10l-3-16M18 15 7 5 5 12l12 5M22 15l5-13 5 5-9 10M22 19l13 3-4 6-10-8M9 36h22"/></>,
  boiler:<><path d="M6 17Q20 2 34 17V32H6ZM14 11V5H26V11M5 21H35M5 28H35M11 32V36M29 32V36"/><circle cx="20" cy="19" r="5"/></>,
  forge:<path d="M10 4H20V18H34V34H5V18H10ZM6 18 16 12 16 18 26 12 26 18M14 34V27Q20 20 26 27V34"/>,
  watch:<path d="M4 16 20 4 36 16ZM8 16V23H32V16M13 23 9 36M27 23 31 36M12 24 30 35M28 24 10 35M20 4V1"/>,
  cannon:<><circle cx="14" cy="28" r="7"/><path d="M8 20 28 6 34 14 17 24M26 7 33 16M19 29H34V34H22"/></>,
  flak:<path d="M7 35H33L29 27H11ZM16 27 7 8 11 5 22 27M20 22 29 6 34 9 24 27M6 30H34"/>,
  wall:<path d="M4 32V9H11V15H17V9H23V15H29V9H36V32ZM4 21H36M4 27H36M19 21V27M12 27V32M28 27V32"/>,
  tool:<path d="M5 31 20 17A10 10 0 0 1 31 5L25 12 29 16 36 10A10 10 0 0 1 23 22L10 36Z"/>,
  jump:<path d="M5 19 20 5 35 19M20 5V32M10 35H30"/>,
  back:<path d="M15 9 5 19 15 29M5 19H23Q34 19 34 32"/>,
  wind:<path d="M5 14H23C32 14 29 2 22 7M3 20H32C38 20 38 10 33 11M6 26H22C30 26 27 37 21 33"/>,
}
export function Icon({name}:{name:string}){
  return <svg className="icon" aria-hidden="true" viewBox="0 0 40 40" stroke="currentColor" strokeWidth="2.1" fill="none" strokeLinecap="round" strokeLinejoin="round">{marks[name]}</svg>
}
