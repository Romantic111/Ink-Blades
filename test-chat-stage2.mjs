import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
const prompts=[];
const failures=[];
const routes=[];
const model=createServer(async(req,res)=>{
  let body='';
  req.setEncoding('utf8');
  for await(const chunk of req)body+=chunk;
  routes.push(req.url);
  prompts.push(JSON.parse(body));
  if(failures.length){res.writeHead(failures.shift());res.end();return;}
  res.end(JSON.stringify({choices:[{message:{content:'私聊回复😊'}}]}));
});
await new Promise(resolve=>model.listen(0,'127.0.0.1',resolve));

const dir = mkdtempSync(join(tmpdir(), 'sjd-stage2-'));
const port = '18781';
const base = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, ['Ink & Blades-服务器/server.mjs'], {
  env: { ...process.env, TRID_DATA: dir, TRID_PORT: port, DEEPSEEK_API_KEY:'test',DAQIAO_BOT_ENABLED:'1',
    DAQIAO_MODEL:'',DEEPSEEK_MODEL:'deepseek-chat',
    DEEPSEEK_BASE_URL:'http://127.0.0.1:'+model.address().port,DAQIAO_MENTION_POLL_MS:'500' },
  stdio: ['ignore', 'pipe', 'inherit'],
});

async function api(path, token, { method = 'GET', body } = {}) {
  const headers = { 'X-SJD-Request': '1' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(base + path, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

try {
  await new Promise((ok, err) => {
    const timer = setTimeout(() => err(Error('startup timeout')), 8000);
    child.once('exit', (code) => {
      clearTimeout(timer);
      err(Error(`server exited ${code}`));
    });
    child.stdout.on('data', (chunk) => {
      if (String(chunk).includes('Local origin ready')) {
        clearTimeout(timer);
        ok();
      }
    });
  });

  // 1. 未鉴权拒绝访问
  const unauth = await api('/api/chat/meta', null);
  assert.equal(unauth.status, 401);

  // 2. 注册 Alice 与 Bob
  const regA = await api('/api/platform/register', null, {
    method: 'POST',
    body: { qq: '71000001', password: 'stage2-password-1', nickname: '周瑜', remember: true },
  });
  assert.equal(regA.status, 200);
  const tokenA = regA.data.token;

  const regB = await api('/api/platform/register', null, {
    method: 'POST',
    body: { qq: '71000002', password: 'stage2-password-2', nickname: '小乔', remember: true },
  });
  assert.equal(regB.status, 200);
  const tokenB = regB.data.token;

  const sesA = (await api('/api/platform/session', tokenA)).data.user;
  const sesB = (await api('/api/platform/session', tokenB)).data.user;

  // 3. 建立好友关系
  const reqFriend = await api('/api/community/friends', tokenA, {
    method: 'POST',
    body: { action: 'request', uid: sesB.uid },
  });
  assert.equal(reqFriend.status, 200);
  const accFriend = await api('/api/community/friends', tokenB, {
    method: 'POST',
    body: { action: 'accept', uid: sesA.uid },
  });
  assert.equal(accFriend.status, 200);

  // 4. 私聊发送、元信息预览、已读回执、置顶与免打扰
  const dmSend = await api('/api/community/messages', tokenA, {
    method: 'POST',
    body: { uid: sesB.uid, body: '明晚江东兵推见' },
  });
  assert.equal(dmSend.status, 200);

  const metaBeforeRead = await api('/api/chat/meta', tokenA);
  assert.equal(metaBeforeRead.status, 200);
  const dmInfoA = metaBeforeRead.data.dmMeta[String(sesB.uid)];
  assert.equal(dmInfoA.lastBody, '明晚江东兵推见');
  assert.equal(dmInfoA.peerLastReadId, 0);

  const dmReadB = await api('/api/chat/read', tokenB, {
    method: 'POST',
    body: { scope: 'dm', target: sesB.uid === sesA.uid ? 0 : sesA.uid },
  });
  assert.equal(dmReadB.status, 200);
  assert.ok(dmReadB.data.lastReadId >= dmInfoA.lastMsgId);

  const stateA = await api(`/api/chat/state?scope=dm&target=${sesB.uid}`, tokenA);
  assert.equal(stateA.status, 200);
  assert.ok(stateA.data.receipts.peerLastReadId >= dmInfoA.lastMsgId);

  const prefA = await api('/api/chat/dm-settings', tokenA, {
    method: 'POST',
    body: { uid: sesB.uid, pinned: true, muted: true },
  });
  assert.equal(prefA.status, 200);
  assert.equal(prefA.data.pinned, true);
  assert.equal(prefA.data.muted, true);

  // 5. 私聊撤回权限与占位文本
  const bobRecallDeny = await api('/api/chat/recall', tokenB, {
    method: 'POST',
    body: { scope: 'dm', id: dmInfoA.lastMsgId },
  });
  assert.equal(bobRecallDeny.status, 403);

  const aliceRecallDm = await api('/api/chat/recall', tokenA, {
    method: 'POST',
    body: { scope: 'dm', id: dmInfoA.lastMsgId },
  });
  assert.equal(aliceRecallDm.status, 200);

  const metaAfterRecall = await api('/api/chat/meta', tokenA);
  assert.equal(metaAfterRecall.data.dmMeta[String(sesB.uid)].lastBody, '[该消息已撤回]');
  const stateAfterRecall = await api(`/api/chat/state?scope=dm&target=${sesA.uid}`, tokenB);
  assert.equal(stateAfterRecall.status, 200);
  assert.ok(stateAfterRecall.data.recalledIds.includes(dmInfoA.lastMsgId));

  // 6. 建群、接受邀请、群消息 @提及、已读回执与群主撤回成员消息
  const createGrp = await api('/api/groups', tokenA, {
    method: 'POST',
    body: { name: '江东水军议事厅', uids: [sesB.uid] },
  });
  assert.equal(createGrp.status, 200);
  const groupId = createGrp.data.id;

  const accGrp = await api('/api/groups/invitations', tokenB, {
    method: 'POST',
    body: { id: groupId, action: 'accept' },
  });
  assert.equal(accGrp.status, 200);

  const bobGrpMsg = await api('/api/groups/messages', tokenB, {
    method: 'POST',
    body: { id: groupId, body: '@周瑜 粮草已清点完毕' },
  });
  assert.equal(bobGrpMsg.status, 200);
  const grpMsgId = bobGrpMsg.data.id;

  const addMention = await api('/api/chat/mentions', tokenB, {
    method: 'POST',
    body: { scope: 'group', target: groupId, msgId: grpMsgId, mentionUids: [sesA.uid] },
  });
  assert.equal(addMention.status, 200);
  assert.equal(addMention.data.count, 1);

  const metaWithMention = await api('/api/chat/meta', tokenA);
  assert.equal(metaWithMention.data.groupMeta[String(groupId)].unreadMentions, 1);

  const readGrpA = await api('/api/chat/read', tokenA, {
    method: 'POST',
    body: { scope: 'group', target: groupId, lastMsgId: grpMsgId },
  });
  assert.equal(readGrpA.status, 200);

  const metaAfterGrpRead = await api('/api/chat/meta', tokenA);
  assert.equal(metaAfterGrpRead.data.groupMeta[String(groupId)].unreadMentions, 0);

  const bobStateGrp = await api(`/api/chat/state?scope=group&target=${groupId}`, tokenB);
  assert.equal(bobStateGrp.status, 200);
  const readerAlice = bobStateGrp.data.receipts.readers.find((r) => Number(r.uid) === Number(sesA.uid));
  assert.ok(readerAlice && readerAlice.lastReadId >= grpMsgId);

  // 群主可以撤回成员消息
  const ownerRecall = await api('/api/chat/recall', tokenA, {
    method: 'POST',
    body: { scope: 'group', id: grpMsgId },
  });
  assert.equal(ownerRecall.status, 200);

  const metaOwnerRecall = await api('/api/chat/meta', tokenA);
  assert.equal(metaOwnerRecall.data.groupMeta[String(groupId)].lastRecalled, true);

  // 7. 公开聊天室 @ 提醒与超过 2 分钟撤回拦截
  const pubPost = await api('/api/platform/chat', tokenB, {
    method: 'POST',
    body: { body: '@周瑜 大厅同步一下赛程' },
  });
  assert.equal(pubPost.status, 200);

  const pubMention = await api('/api/chat/mentions', tokenB, {
    method: 'POST',
    body: { scope: 'public', mentionUids: [sesA.uid] },
  });
  assert.equal(pubMention.status, 200);
  assert.equal(pubMention.data.count, 1);
  const pubMsgId = pubMention.data.msgId;

  const metaPubA = await api('/api/chat/meta', tokenA);
  assert.equal(metaPubA.data.publicMeta.unreadMentions, 1);

  const pubReadA = await api('/api/chat/read', tokenA, {
    method: 'POST',
    body: { scope: 'public', lastMsgId: pubMsgId },
  });
  assert.equal(pubReadA.status, 200);

  // 模拟超时（> 2 分钟），验证非群主普通发送者不可撤回超时消息
  const sqlite = new DatabaseSync(join(dir, 'competition.sqlite'));
  sqlite.prepare('UPDATE platform_chat SET posted=? WHERE id=?').run(Date.now() - 180_000, pubMsgId);
  sqlite.close();

  const expiredRecall = await api('/api/chat/recall', tokenB, {
    method: 'POST',
    body: { scope: 'public', id: pubMsgId },
  });
  assert.equal(expiredRecall.status, 403);

  const botFriend=(token,uid)=>api('/api/community/friends',token,{method:'POST',body:{action:'chat-bot',uid}});
  assert.equal((await botFriend(tokenA,sesB.uid)).status,403);
  // 等待前面普通私聊的一秒发送冷却。
  await new Promise(resolve=>setTimeout(resolve,1050));
  for(const [token,body] of [[tokenA,'甲的私聊'],[tokenB,'乙的私聊']]){
    assert.equal((await botFriend(token,9178)).status,200);
    assert.equal((await api('/api/community/messages',token,{method:'POST',body:{uid:9178,body}})).status,200);
  }
  for(const token of [tokenA,tokenB]){
    let messages;
    for(let i=0;i<40;i++){
      messages=(await api('/api/community/messages?uid=9178',token)).data.messages;
      if(messages.length===2)break;
      await new Promise(resolve=>setTimeout(resolve,200));
    }
    assert.equal(messages[1]?.body,'私聊回复😊');
    const context=prompts.find(p=>p.messages.at(-1).content===messages[0].body);
    assert.equal(context.messages.length,2);
    assert.equal(context.model,'deepseek-flash');
    assert.equal(context.thinking.type,'disabled');
  }
  const dmDb=new DatabaseSync(join(dir,'competition.sqlite'));
  try {
    const {runBotDm,BOT_ID}=await import('./Ink & Blades-服务器/ai-bot.mjs');
    const {id:sender}=dmDb.prepare('SELECT id FROM platform_user WHERE uid=?').get(sesA.uid);
    const msg=Number(dmDb.prepare('INSERT INTO platform_dm(sender,recipient,body,posted) VALUES(?,?,?,?)')
      .run(sender,BOT_ID,'撤回测试',Date.now()).lastInsertRowid);
    assert.equal((await api('/api/chat/recall',tokenA,{method:'POST',body:{scope:'dm',id:msg}})).status,200);
    const before=prompts.length;
    await runBotDm(dmDb,BOT_ID,{baseUrl:'http://127.0.0.1:'+model.address().port},{sender,msg});
    assert.equal(prompts.length,before);
    // 停止后台轮询，避免与下面手动触发的私聊任务争抢同一条消息。
    const stopped=new Promise(resolve=>child.once('exit',resolve));
    child.kill();
    await stopped;
    const receipt=()=>dmDb.prepare('SELECT dm_last_read_id AS id FROM chat_dm_pref WHERE user_id=? AND peer_id=?').get(BOT_ID,sender).id;
    assert.ok(receipt()>0 && receipt()<msg);
    async function simulate(status){
      failures.push(status);
      const next=Number(dmDb.prepare('INSERT INTO platform_dm(sender,recipient,body,posted) VALUES(?,?,?,?)').run(sender,BOT_ID,'测试',Date.now()).lastInsertRowid);
      dmDb.prepare('INSERT OR REPLACE INTO bot_dm_pending(sender,msg) VALUES(?,?)').run(sender,next);
      await runBotDm(dmDb,BOT_ID,{baseUrl:'http://127.0.0.1:'+model.address().port},{sender,msg:next});
      assert.equal(receipt(),next);
      return dmDb.prepare('SELECT body FROM platform_dm WHERE sender=? AND recipient=? ORDER BY id DESC LIMIT 1').get(BOT_ID,sender).body;
    }
    assert.match(await simulate(429),/频繁/);
    assert.match(await simulate(401),/管理员/);
    assert.equal(await simulate(503),'私聊回复😊');
    const {callDeepSeek}=await import('./Ink & Blades-服务器/ai-bot.mjs');
    failures.push(404);
    const config={baseUrl:'http://127.0.0.1:'+model.address().port+'/v1/chat/completions/',model:'deepseek-flash'};
    assert.equal(await callDeepSeek([],config),'私聊回复😊');
    assert.deepEqual(routes.slice(-2),['/v1/chat/completions','/v1/chat/completions']);
    assert.deepEqual(prompts.slice(-2).map(p=>p.model),['deepseek-flash','deepseek-v4-flash']);
    failures.push(404,404);
    await assert.rejects(callDeepSeek([],config),{status:404});
  } finally { dmDb.close(); }
  console.log('Stage 2 chat enhancements tests PASS');
} finally {
  model.close();
  if (!child.killed && child.exitCode === null) {
    const exitPromise = new Promise((resolve) => child.once('exit', resolve));
    child.kill();
    await Promise.race([exitPromise, new Promise((resolve) => setTimeout(resolve, 2000))]);
  }
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  } catch {
    // Windows 临时目录锁释放延迟时忽略清理异常
  }
}
