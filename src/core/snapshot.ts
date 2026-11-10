import {blank,civil,type Dashboard,type Day,type Detail,type Phase} from "./model";
import {labels} from "./labels";
import {calendarDate} from "../garmin/requests";

export const snapshotFormat="cirqa.garmin.v1";
function record(v:unknown):v is Record<string,unknown>{return typeof v==="object"&&v!==null&&!Array.isArray(v)}
export function readSnapshot(text:string):Dashboard {
  if(text.length>2_000_000)throw Error("size");
  const v:unknown=JSON.parse(text);
  if(!record(v)||v.format!==snapshotFormat||!(v.source==="Fitness AI Connector"||v.source==="Garmin Connect Personal API")||typeof v.retrieved!=="string"||!Number.isFinite(Date.parse(v.retrieved))||!Array.isArray(v.days)||v.days.length>366)throw Error("schema");
  const days:Day[]=[], seen=new Set<string>();
  for(const row of v.days){
    if(!record(row)||typeof row.date!=="string"||!record(row.values))throw Error("schema");
    const day=blank(calendarDate(row.date));
    if(seen.has(day.date))throw Error("schema");
    for(const [key,value] of Object.entries(row.values)){
      if(!Object.hasOwn(labels,key))continue;
      if(typeof value==="number"&&Number.isFinite(value))day.values[key]=value;
      else if((key==="sleepStart"||key==="sleepEnd")&&typeof value==="string"&&Number.isFinite(Date.parse(value)))day.values[key]=value;
    }
    if(!Object.keys(day.values).length)continue;
    if(record(row.measured)&&typeof row.measured.battery==="number"&&Number.isFinite(row.measured.battery))day.measured.battery=row.measured.battery;
    day.retrieved=v.retrieved;days.push(day);seen.add(day.date);
  }
  if(!days.length)throw Error("missing");
  return {today:civil(),days:days.sort((a,b)=>a.date.localeCompare(b.date)),retrieved:v.retrieved,activities:[],statuses:{},sync:v.source};
}

export function readSnapshotDetails(text:string):Record<string,Detail>{
  const doc=JSON.parse(text),result:Record<string,Detail>={};
  if(!record(doc.details))return result;
  for(const [date,v] of Object.entries(doc.details)){
    if(!record(v)||!/^\d{4}-\d{2}-\d{2}$/.test(date))continue;
    const detail:Detail={series:{},phases:[],readings:{}};
    for(const key of ["battery","rhr","hrv"]){
      const rows=record(v.series)?v.series[key]:null;
      if(Array.isArray(rows))detail.series[key]=rows.filter(p=>record(p)&&Number.isFinite(p.time)&&(p.value===null||Number.isFinite(p.value))).map(p=>({time:p.time,value:p.value}));
    }
    if(Array.isArray(v.phases))detail.phases=v.phases.filter(p=>record(p)&&Number.isFinite(p.start)&&Number.isFinite(p.end)&&Number(p.end)>Number(p.start)&&["deep","light","rem","awake"].includes(String(p.stage))).map(p=>({start:p.start,end:p.end,stage:p.stage as Phase["stage"]}));
    result[date]=detail;
  }
  return result;
}
