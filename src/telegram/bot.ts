import { createHmac, timingSafeEqual } from "node:crypto";
import { db, overview } from "../server/db";
import { enabledFamilies, synchronize } from "../server/sync";
import { civil } from "../core/model";
import { kinds, titles, widgetHtml, widgetState, type Kind } from "./widgets";
export function webhookSecret() {
  const secret=process.env.SESSION_SECRET;if(!secret||secret.length<32)throw Error("BOT_CONFIGURATION");
  return createHmac("sha256",secret).update("cirqa:telegram:webhook:v1").digest("hex");
}
export function validWebhook(value:string|null) {
  const expected=webhookSecret();return !!value&&value.length===expected.length&&timingSafeEqual(Buffer.from(value),Buffer.from(expected));
}
export async function telegram<T=unknown>(method:string,body:unknown):Promise<T> {
  const token=process.env.BOT_TOKEN;if(!token)throw Error("BOT_CONFIGURATION");
  const r=await fetch(`https://api.telegram.org/bot${token}/${method}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(10000),cache:"no-store"});
  const j=await r.json();if(!r.ok||!j.ok)throw Error("TELEGRAM_"+method+"_"+(j.error_code??r.status));return j.result as T;
}
let ready:Promise<unknown>|undefined;
export function widgetTables(){return ready??=(db().query(`CREATE TABLE IF NOT EXISTS cirqa_widget_messages(message_id bigint PRIMARY KEY,kind text NOT NULL,day_offset integer NOT NULL DEFAULT 0,updated timestamptz NOT NULL DEFAULT now()); CREATE TABLE IF NOT EXISTS cirqa_widget_updates(update_id bigint PRIMARY KEY,created timestamptz NOT NULL DEFAULT now());`)).catch(e=>{ready=undefined;throw e})}
const data=()=>overview(civil(),enabledFamilies().map(f=>f.name));
export async function setupWidgets(){
  await widgetTables();
  const origin=process.env.APP_ORIGIN;if(!origin?.startsWith("https://"))throw Error("BOT_CONFIGURATION");
  const current=await telegram<{url:string}>("getWebhookInfo",{});
  const url=origin+"/api/telegram/webhook";
  if(current.url&&current.url!==url)throw Error("BOT_WEBHOOK_CONFLICT");
  await telegram("setWebhook",{url,secret_token:webhookSecret(),allowed_updates:["message","widget_query"],max_connections:4});
  return {configured:true};
}
export async function sendWidgets(){
  await widgetTables();const dashboard=await data();const sent=[];
  for(const kind of kinds){
    const message=await telegram<{message_id:number}>("sendWidget",{chat_id:process.env.TELEGRAM_USER_ID,html:widgetHtml(kind),chat_data:widgetState(dashboard,kind),allow_queries:true,is_shared:false,protect_content:true,width:360,caption:titles[kind]+" · CIRQA",reply_markup:{inline_keyboard:[[{text:"Открыть CIRQA",web_app:{url:process.env.APP_ORIGIN}}]]}});
    await db().query("INSERT INTO cirqa_widget_messages(message_id,kind) VALUES($1,$2) ON CONFLICT DO NOTHING",[message.message_id,kind]);sent.push({kind,messageId:message.message_id});
    await new Promise(r=>setTimeout(r,1100));
  }
  return {sent};
}
export function parseWidgetRequest(input:unknown){
  if(typeof input!=="string")return null;
  const match=/^cw:(day|battery|sleep|steps|recovery):(get|sync):([01])$/.exec(input);
  return match?{kind:match[1] as Kind,action:match[2],offset:Number(match[3])}:null;
}
export function ownerChat(from:unknown,chat:unknown){
  const f=from as {id?:unknown}|null,c=chat as {id?:unknown,type?:unknown}|null;
  return typeof f?.id==="number"&&Number.isSafeInteger(f.id)&&String(f.id)===process.env.TELEGRAM_USER_ID&&c?.type==="private"&&c.id===f.id;
}
export async function processTelegramUpdate(update:Record<string,any>){
  const q=update.widget_query;
  if(q){
    if(!ownerChat(q.from,q.chat)||q.type?.type!=="data"||typeof q.id!=="string"||!Number.isSafeInteger(q.message_id))return;
    const request=parseWidgetRequest(q.data);if(!request)return;
    await widgetTables();
    const row=(await db().query("SELECT kind FROM cirqa_widget_messages WHERE message_id=$1",[q.message_id])).rows[0];
    if(row?.kind!==request.kind)return;
    const snapshot=await data();const pending=request.action==="sync";
    const state=widgetState(snapshot,request.kind,request.offset,pending?"Запрошена синхронизация Garmin…":"");
    await telegram("answerWidgetQuery",{widget_query_id:q.id,data:state});
    await db().query("UPDATE cirqa_widget_messages SET day_offset=$2,updated=now() WHERE message_id=$1",[q.message_id,request.offset]);
    await telegram("editMessageWidgetData",{chat_id:q.chat.id,message_id:q.message_id,chat_data:state});
    if(pending){
      let notice="";
      try{const result=await synchronize();if(result.busy)notice="Синхронизация уже идёт. Повторите обновление позже.";else if(Object.values(result.statuses).some(s=>s!=="ok"))notice="Обновлено частично. Подробности в CIRQA."}catch{notice="Garmin временно недоступен. Показаны сохранённые данные."}
      const latest=await data();
      // Refresh all five cards, preserving each card's selected day.
      const cards=await db().query("SELECT message_id,kind,day_offset FROM cirqa_widget_messages ORDER BY message_id DESC LIMIT 20");
      for(const card of cards.rows){
        try{await telegram("editMessageWidgetData",{chat_id:process.env.TELEGRAM_USER_ID,message_id:card.message_id,chat_data:widgetState(latest,card.kind,card.day_offset,notice)})}catch{/* Deleted/unchanged messages do not prevent updating the rest. */}
        await new Promise(r=>setTimeout(r,1100));
      }
    }
    return;
  }
  const m=update.message;
  if(!m||!ownerChat(m.from,m.chat)||typeof m.text!=="string"||!/^\/(widgets|start)(?:@\w+)?(?:\s|$)/.test(m.text))return;
  await widgetTables();
  const inserted=await db().query("INSERT INTO cirqa_widget_updates(update_id) VALUES($1) ON CONFLICT DO NOTHING RETURNING update_id",[update.update_id]);
  if(!inserted.rowCount)return;
  await sendWidgets();
}
