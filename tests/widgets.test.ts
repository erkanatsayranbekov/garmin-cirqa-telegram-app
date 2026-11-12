import test from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { kinds, widgetHtml, widgetState } from "../src/telegram/widgets";
import { demoOverview } from "../src/core/demo";
import { ownerChat, parseWidgetRequest, validWebhook, webhookSecret } from "../src/telegram/bot";
import { POST } from "../app/api/telegram/webhook/route";
test("five widgets stay within Telegram byte limits and keep health data out of HTML",()=>{
  for(const kind of kinds){
    const html=widgetHtml(kind),state=widgetState(demoOverview(),kind);
    assert.ok(Buffer.byteLength(html)<=32768);
    assert.ok(deflateSync(html,{level:9}).length<=4096);
    assert.ok(Buffer.byteLength(state)<=1024);
    assert.ok(!html.includes("publicData"));
    assert.ok(!html.includes("fetch("));
    assert.ok(!html.includes("2026-11-10"));
    assert.ok(html.includes("chatDataChanged"));
  }
});
test("widget preserves zeros, missing observations and selected civil day",()=>{
  const d=demoOverview();const day=d.days.find(x=>x.date===d.today)!;day.values={steps:0,stepGoal:10000};
  const steps=JSON.parse(widgetState(d,"steps"));assert.equal(steps.r[0][1],"0");assert.equal(steps.p,0);
  const sleep=JSON.parse(widgetState(d,"sleep"));assert.equal(sleep.r[0][1],"—");
  assert.notEqual(JSON.parse(widgetState(d,"day",1)).d,d.today);
});
test("webhook and widget access reject other users, forwarded chats and arbitrary actions",async()=>{
  process.env.SESSION_SECRET="widget-test-secret".repeat(3);process.env.TELEGRAM_USER_ID="13";
  assert.equal(validWebhook(null),false);assert.equal(validWebhook("a".repeat(64)),false);assert.equal(validWebhook(webhookSecret()),true);
  assert.equal(ownerChat({id:13},{id:13,type:"private"}),true);
  assert.equal(ownerChat({id:14},{id:13,type:"private"}),false);
  assert.equal(ownerChat({id:13},{id:13,type:"group"}),false);
  assert.equal(ownerChat({id:13},null),false);
  assert.deepEqual(parseWidgetRequest("cw:sleep:sync:1"),{kind:"sleep",action:"sync",offset:1});
  for(const v of ["cw:sleep:sync:90","cw:fake:get:0","cw:day:delete:0",null])assert.equal(parseWidgetRequest(v),null);
  const response=await POST(new Request("https://example.test/api/telegram/webhook",{method:"POST",body:'{"update_id":1}'}));
  assert.equal(response.status,403);
});
