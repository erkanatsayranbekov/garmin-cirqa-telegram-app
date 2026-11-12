import { authenticate, checkOrigin, Denied } from "../server/auth";
import { setupWidgets, sendWidgets } from "./bot";
export async function adminWidgets(req:Request, action:"setup"|"send"){
  try{
    checkOrigin(req);authenticate(req);
    return Response.json(await (action==="setup"?setupWidgets():sendWidgets()),{headers:{"Cache-Control":"private, no-store"}});
  }catch(e){return Response.json({error:e instanceof Denied?"access":"temporary"},{status:e instanceof Denied?403:503,headers:{"Cache-Control":"no-store"}})}
}
