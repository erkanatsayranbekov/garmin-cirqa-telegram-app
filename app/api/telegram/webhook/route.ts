import { after } from "next/server";
import { processTelegramUpdate, validWebhook } from "../../../../src/telegram/bot";
export const runtime="nodejs";
export const maxDuration=300;
export async function POST(req:Request){
  try{
    if(!validWebhook(req.headers.get("x-telegram-bot-api-secret-token")))return Response.json({error:"access"},{status:403});
    if(Number(req.headers.get("content-length"))>65536)return new Response(null,{status:413});
    const text=await req.text();if(text.length>65536)return new Response(null,{status:413});
    const update=JSON.parse(text);
    if(!update||!Number.isSafeInteger(update.update_id))return new Response(null,{status:400});
    after(async()=>{try{await processTelegramUpdate(update)}catch{console.error("TELEGRAM_WIDGET_UPDATE_FAILED")}});
    return Response.json({ok:true},{headers:{"Cache-Control":"no-store"}});
  }catch{return Response.json({error:"input"},{status:400})}
}
