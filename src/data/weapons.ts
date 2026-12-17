export const cannon={
  kind:'salvo' as const,range:245,watchBonus:80,energy:6,reload:3.1,spacing:.12,damage:26,secondary:8,
  enemy:{range:240,reload:10,damage:12},speed:93.75,minFlight:.4,
}
export const flak={kind:'defense' as const,speed:155,range:82,interval:.075,reload:13,rounds:3,minSlope:-.02,radius:.55}
export type Salvo=typeof cannon
export type Defense=typeof flak
export const gunPivot=1.79
export const barrelLength=2
export const flightSeconds=(gun:Salvo,pivotRange:number)=>Math.max(gun.minFlight,(pivotRange-barrelLength)/gun.speed)
