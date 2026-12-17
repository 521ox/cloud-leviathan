import type { ReactNode } from 'react'
import type { Part } from './data/modules'

// Side-elevation engineering schematics for the Fortress Blueprint drafting view.
const drawings: Record<Part, ReactNode> = {
  turbine: (
    <>
      <circle cx="130" cy="48" r="36" strokeDasharray="3 4" opacity=".32" />
      <path d="M98 98h64M106 98l5-10h38l5 10M116 88l6-34h16l6 34M122 54V48h16v6" />
      <path d="M124 88v-28m12 28v-28M114 93h32" opacity=".55" />
      <circle cx="130" cy="48" r="8" stroke="#ecd19c" strokeWidth="1.5" />
      <circle cx="130" cy="48" r="3" fill="#ecd19c" stroke="none" />
      {[0, 45, 90, 135, 180, 225, 270, 315].map(a => (
        <path
          key={a}
          d="M130 40 L125 14 L135 16 L132 40"
          transform={`rotate(${a} 130 48)`}
          fill={a % 90 === 0 ? '#ecd19c1c' : 'none'}
          stroke={a % 90 === 0 ? '#ecd19c' : 'currentColor'}
          strokeWidth={a % 90 === 0 ? '1.3' : '1'}
        />
      ))}
      <path d="M174 14v84m-4-84h8m-4 84h8" strokeDasharray="2 2" opacity=".35" />
    </>
  ),
  boiler: (
    <>
      <path d="M84 98h92M94 98l6-10h60l6 10" />
      <path d="M102 88V48a28 24 0 0 1 56 0v40Z" fill="#ecd19c0d" />
      <path d="M102 60h56M102 74h56" opacity=".55" />
      <path d="M116 27V12h12v14M134 27V15h10v12M114 12h16M132 15h14" />
      <path d="M94 74h8M94 74v-26l8-6M158 58h14v24h-14" stroke="#ecd19c" strokeWidth="1.2" />
      <circle cx="130" cy="48" r="10" stroke="#ecd19c" strokeWidth="1.4" />
      <path d="M130 48l5-5" stroke="#ecd19c" strokeWidth="1.4" />
      <path d="M118 88v-16a12 12 0 0 1 24 0v16" stroke="#f5947d" opacity=".8" />
      <path d="M123 88v-14m7 14v-16m7 16v-14" opacity=".55" />
    </>
  ),
  forge: (
    <>
      <path d="M82 98h96M90 98l5-8h70l5 8" />
      <path d="M98 90V52l12-14h40l12 14v38Z" fill="#ecd19c0d" />
      <path d="M116 38V14h28v24M112 14h36M116 24h28" />
      <path d="M108 90V66a22 16 0 0 1 44 0v24" stroke="#ecd19c" strokeWidth="1.35" />
      <path d="M114 90V72h32v18" stroke="#f5947d" opacity=".85" />
      <path d="M122 90l4-10 4 7 4-9 4 12" stroke="#f5947d" />
      <path d="M98 62H84v18h14M162 56h12v28h-12" opacity=".7" />
      <path d="M84 54l14-8m76 10l-12-8" strokeDasharray="2 2" opacity=".4" />
    </>
  ),
  hook: (
    <>
      <path d="M82 98h96M92 98l6-10h64l6 10" />
      <path d="M102 88L124 18h12l22 70M108 68h44M114 48h32M106 88l42-40M154 88l-42-40" />
      <circle cx="130" cy="70" r="14" stroke="#ecd19c" strokeWidth="1.4" fill="#ecd19c12" />
      <circle cx="130" cy="70" r="5" />
      <path d="M124 18l30-6 6 8-12 6M156 14v32" stroke="#ecd19c" strokeWidth="1.3" />
      <path d="M156 46c0 10-9 12-11 6m11-6c0 10 9 12 11 6m-11 4v8" stroke="#8fd6d0" strokeWidth="1.4" />
    </>
  ),
  watch: (
    <>
      <path d="M86 98h88M96 98l6-8h56l6 8" />
      <path d="M108 90l10-44h24l10 44M114 68h32M110 88l34-20M150 88l-34-20" />
      <path d="M100 46h60l-6-10h-48Z" fill="#ecd19c12" />
      <path d="M108 36V22h44v14" stroke="#ecd19c" strokeWidth="1.35" />
      <path d="M119 36V22m11 14V22m11 14V22" opacity=".7" />
      <path d="M102 22l28-12 28 12ZM130 10V4" stroke="#ecd19c" />
      <path d="M158 29h36M158 25l32-9M158 33l32 9" stroke="#8fd6d0" strokeDasharray="3 3" opacity=".55" />
    </>
  ),
  cannon: (
    <>
      <path d="M76 98h108M86 98l6-10h76l6 10" />
      <path d="M98 88v-8h64v8M108 80l8-28h28l8 28" />
      <g transform="rotate(-17 128 54)">
        <path d="M88 44h76v20H88Z" fill="#ecd19c14" stroke="#ecd19c" strokeWidth="1.5" />
        <path d="M164 41h10v26h-10Z" stroke="#ecd19c" strokeWidth="1.5" />
        <path d="M108 42v24M136 42v24M88 47h-8v14h8" />
      </g>
      <circle cx="128" cy="54" r="7" stroke="#ecd19c" fill="#071924" />
      <path d="M174 34l28-9" stroke="#f5947d" strokeDasharray="3 3" opacity=".65" />
    </>
  ),
  flak: (
    <>
      <path d="M80 98h100M92 98l6-10h64l6 10" />
      <path d="M104 88l8-28h36l8 28M112 66h36" />
      <path d="M116 60V42h28v18Z" fill="#ecd19c12" stroke="#ecd19c" strokeWidth="1.3" />
      <g transform="rotate(-38 134 46)">
        <path d="M134 38h52v5h-52ZM134 48h52v5h-52Z" stroke="#ecd19c" strokeWidth="1.3" />
        <path d="M186 36h6v9h-6ZM186 46h6v9h-6Z" />
      </g>
      <path d="M102 46h14v14h-14ZM106 46v-7m4 7v-7m4 7v-7" stroke="#ecd19c" opacity=".85" />
      <path d="M174 16l20-12m-14 20l20-12" stroke="#8fd6d0" strokeDasharray="2 3" opacity=".6" />
    </>
  ),
  wall: (
    <>
      <path d="M74 98h112M82 98l6-8h84l6 8" />
      <path d="M88 90V36h18v12h14V36h20v12h14V36h18v54Z" fill="#ecd19c12" stroke="#ecd19c" strokeWidth="1.4" />
      <path d="M88 60h84M88 76h84M116 60v16M144 60v16M102 76v14M130 76v14M158 76v14" opacity=".65" />
      <circle cx="97" cy="48" r="2" fill="#ecd19c" stroke="none" />
      <circle cx="130" cy="48" r="2" fill="#ecd19c" stroke="none" />
      <circle cx="163" cy="48" r="2" fill="#ecd19c" stroke="none" />
      <path d="M186 36v54m-4-54h8m-4 54h8" strokeDasharray="2 2" opacity=".35" />
    </>
  ),
}

export function BlueprintSchematic({ part }: { part: Part }) {
  return (
    <svg className="schematic" viewBox="0 0 260 112" aria-hidden="true" fill="none" stroke="#dbe7e4cc" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
      <path d="M16 98h228" stroke="#ecd19c42" strokeDasharray="4 4" />
      <path d="M16 14h10m-10 0v10M244 14h-10m10 0v10M16 98h10m-10 0v-10M244 98h-10m10 0v-10" stroke="#ecd19c5c" strokeWidth="1" />
      {drawings[part]}
    </svg>
  )
}
