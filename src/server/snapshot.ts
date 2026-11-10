import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {readSnapshot} from "../core/snapshot";
import type {Dashboard} from "../core/model";

// This file is outside public/. Call only after checking the owner's session.
export async function storedSnapshot(){
  try{return readSnapshot(await readFile(resolve(".private/garmin-dashboard.json"),"utf8"))}
  catch{return null}
}
export function fillMissingDays(primary:Dashboard,snapshot:Dashboard|null):Dashboard {
  if(!snapshot)return primary;
  let used=false;
  for(const backup of snapshot.days){
    const day=primary.days.find(row=>row.date===backup.date);
    if(day&&!Object.keys(day.values).length){Object.assign(day,backup);used=true}
  }
  if(used){primary.sync=snapshot.sync;primary.retrieved=[primary.retrieved,snapshot.retrieved].filter((v):v is string=>!!v).sort().pop()??null}
  return primary;
}
