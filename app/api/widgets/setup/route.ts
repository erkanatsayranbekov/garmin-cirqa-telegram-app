import { adminWidgets } from "../../../../src/telegram/admin";
export const runtime="nodejs";
export const maxDuration=300;
export const POST=(req:Request)=>adminWidgets(req,"setup");
