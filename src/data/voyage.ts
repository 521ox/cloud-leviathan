export const seaRadius=2240
export const islandRange=145
export const chartRadius=seaRadius+islandRange
export const storm={x:30,z:-430,radius:230}
export const poison={x:-395,z:-165,radius:195}

export const skills={
  dive:{name:'潜云',key:'C',cost:22,duration:6,cooldown:16},
  ram:{name:'冲撞',key:'V',cost:30,duration:1.6,cooldown:12},
  overdrive:{name:'心脏超频',key:'G',cost:0,duration:30,cooldown:65},
} as const
export type Skill=keyof typeof skills
