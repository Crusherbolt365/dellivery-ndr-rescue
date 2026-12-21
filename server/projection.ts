import type {Workspace} from './service.ts'
import type {Case} from './agent.ts'

export const chat=(c:Case)=>c.events.filter(e=>['agent','customer','ops'].includes(e.kind))
export const details=(c:Case)=>({
 id:c.id,awb:c.awb,brand:c.brand,customer:c.customer,lang:c.lang,phase:c.phase,reason:c.reason,created:c.created,updated:c.updated,mode:c.mode,amount:c.amount,city:c.city,item:c.item,attempt:c.attempt,
 events:c.events,action:c.commands.find(k=>k.done)?.action, resolved:c.resolved
})
export function overview(w:Workspace){
 const all=Object.values(w.cases).sort((a,b)=>b.updated-a.updated)
 const rows=all.map(c=>{
 const messages=chat(c)
 return {id:c.id,awb:c.awb,brand:c.brand,customer:c.customer,lang:c.lang,phase:c.phase,reason:c.reason,updated:c.updated,last:messages.at(-1)?.text||'No outreach',action:c.commands.find(k=>k.done)?.action}
 })
 const contacted=all.filter(c=>c.events.some(e=>e.kind==='agent')).length
 const outbound=all.reduce((s,c)=>s+c.events.filter(e=>e.kind==='agent'||e.kind==='ops').length,0)
 const resolved=all.filter(c=>c.resolved)
 const rescued=resolved.filter(c=>c.commands.some(cmd=>cmd.done&&['reattempt','address','payment-mode'].includes(cmd.action))).length
 const times=resolved.map(c=>c.resolved!-c.created).sort((a,b)=>a-b)
 const median=times.length?(times[Math.floor((times.length-1)/2)]+times[Math.floor(times.length/2)])/2:null
 const cost=outbound*Number(process.env.MESSAGE_COST_INR||0.5)
 return {rows,lastPoll:w.lastPoll,metrics:{contacted,resolved:resolved.length,rescued,median,cost,outbound,rate:contacted?rescued/contacted*100:0},activity:all.flatMap(c=>c.events.filter(e=>e.kind==='tms'||e.kind==='system').map(e=>({...e,id:c.id,awb:c.awb,brand:c.brand}))).sort((a,b)=>b.at-a.at).slice(0,100)}
}
export type Summary=ReturnType<typeof overview>
export type Detail=ReturnType<typeof details>

