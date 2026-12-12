import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { chatText } from './chat-quote.mjs';

const derive = promisify(scrypt);
export const isPlatformPassword = password => typeof password === 'string' && password.length >= 8 && password.length <= 128;
export async function hashPlatformPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return salt + ':' + (await derive(password, salt, 64)).toString('hex');
}
const digest = value => createHash('sha256').update(value).digest('hex');
const day = 86400000;
const cookieName = '__Host-sjd-session';
const attempts = new Map();
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
export const isQQ = value => typeof value === 'string' && /^[1-9][0-9]{4,19}$/.test(value);
const level = row => row.uid === 8888 ? 99 : Math.min(99,1+Math.floor(row.xp/100));

function normalizeNickname(value){
  const name=typeof value==='string'?value.normalize('NFKC').trim():'';
  if(!name||Array.from(name).length>24||/[\p{Cc}]|(?![\u200D\uFE0E\uFE0F])\p{Cf}/u.test(name))fail(400,'昵称须为 1–24 字，且不能包含控制字符。');
  const key=name.toLowerCase();
  if(/^[0-9]+$/.test(key))fail(400,'昵称须包含至少一个非数字字符。');
  return {name,key};
}

const sessionUser = user => user ? {qq:user.qq,nickname:user.nickname,role:user.role,isModerator:Boolean(user.isModerator),uid:user.uid,xp:user.xp,level:level(user),hasAvatar:Boolean(user.hasAvatar)} : null;
export function allocateUid(occupied) {
  for(let low=1000;low<1e14;low*=10) {
    const count=low*9, start=randomInt(count);
    for(let offset=0;offset<count;offset++){
      const uid=low+(start+offset)%count;
      if(uid!==8888&&uid!==9178&&!occupied.has(uid))return uid;
    }
  }
  throw Error('UID capacity exhausted');
}
export function backfillProfiles(db){
  const rows=db.prepare('SELECT id,uid,nickname FROM platform_user').all();
  const occupied=new Set(rows.map(row=>row.uid));
  const save=db.prepare('UPDATE platform_user SET uid=? WHERE id=?');
  for(const row of rows){
    if(row.uid!=null)continue;
    const uid=row.nickname==='阴雨天'?8888:allocateUid(occupied);
    save.run(uid,row.id);
    occupied.add(uid);
  }
}

function throttle(request, action, limit, key = '') {
  const now = Date.now();
  for(const [id, record] of attempts) if(record.until <= now) attempts.delete(id);
  const ip = request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() || 'local';
  const id = [action, ip, key].join(':');
  const record = attempts.get(id) ?? { count:0, until: now + 300000 };
  if(record.count >= limit || (!attempts.has(id) && attempts.size >= 10000)) fail(429, '操作过于频繁，请稍后再试。');
  record.count++;
  attempts.set(id, record);
}

function sql(env, query, ...values) {
  return env.DB.withSession('first-primary').prepare(query).bind(...values);
}

function sessionId(request) {
  // 优先解析 Authorization: Bearer 令牌（Tauri 客户端通道），回退兼容同源 Cookie
  const bearer = request.headers.get('authorization')?.match(/^Bearer\s+([0-9a-f]{64})$/i)?.[1];
  if (bearer) return bearer.toLowerCase();
  return request.headers.get('cookie')?.match(/(?:^|;\s*)__Host-sjd-session=([0-9a-f]{64})(?:;|$)/)?.[1];
}

export async function platformIdentity(request, env) {
  const session = sessionId(request);
  if(!session) return null;
  return sql(env, `SELECT u.id,u.qq,u.nickname,u.uid,u.xp,u.avatar IS NOT NULL AS hasAvatar,COALESCE(u.legacy_token,u.id) AS token,
    CASE WHEN u.organizer=1 THEN 'admin' ELSE COALESCE(a.role,'member') END AS role,
    EXISTS(SELECT 1 FROM platform_moderator pm WHERE pm.user_id=u.id) AS isModerator,
    COALESCE(a.name,u.nickname) AS name FROM platform_session s JOIN platform_user u ON u.id=s.user_id
    LEFT JOIN account a ON a.token=COALESCE(u.legacy_token,u.id)
    WHERE s.digest=? AND s.expires>?`,digest(session),Date.now()).first();
}

function cookie(value, seconds) {
  const maxAge = seconds === undefined ? '' : '; Max-Age=' + seconds;
  return cookieName + '=' + value + '; Path=/; Secure; HttpOnly; SameSite=Strict' + maxAge;
}

async function newSession(request, env, id, remember, passwordHash) {
  const secret = randomBytes(32).toString('hex');
  const current = sessionId(request);
  if(current) await sql(env,'DELETE FROM platform_session WHERE digest=?',digest(current)).run();
  await sql(env,'DELETE FROM platform_session WHERE expires<=?',Date.now()).run();
  const age = remember ? 30 * day : day;
  const expiresAt = Date.now() + age;
  const token = digest(secret);
  if(passwordHash===undefined){
    await sql(env,'INSERT INTO platform_session VALUES (?,?,?)',token,id,expiresAt).run();
  }else{
    const result=await sql(env,`INSERT INTO platform_session(digest,user_id,expires)
      SELECT ?,id,? FROM platform_user WHERE id=? AND password_hash=?`,token,expiresAt,id,passwordHash).run();
    if(!result.meta.changes)fail(401,'QQ 或密码错误，请重新登录。');
  }
  return Response.json({ok:true, token:secret, expiresAt}, {headers:{'Set-Cookie':cookie(secret,remember?age/1000:undefined),'Cache-Control':'no-store'}});
}

export async function platformApi(request, env, route, readBody) {
  if(request.method==='GET' && route==='session') {
    const user = await platformIdentity(request, env);
    return {user:sessionUser(user)};
  }
  if(request.method==='POST' && ['register','login','logout','chat','grant-judge','avatar','nickname'].includes(route)
    && request.headers.get('x-sjd-request')!=='1') fail(403,'请从本站页面操作。');
  if(request.method==='POST' && route==='logout') {
    const current=sessionId(request);
    if(current) await sql(env,'DELETE FROM platform_session WHERE digest=?',digest(current)).run();
    return Response.json({ok:true}, {headers:{'Set-Cookie':cookie('',0),'Cache-Control':'no-store'}});
  }
  if(request.method==='POST' && ['register','login'].includes(route)) {
    throttle(request, 'auth', 18);
    const {qq,password,nickname,remember,legacy}=await readBody(request);
    if(!isQQ(qq)||!isPlatformPassword(password)) fail(400,'请输入有效 QQ 号和 8–128 位密码。');
    if(route==='login') {
      throttle(request,'login',8,qq);
      const user=await sql(env,'SELECT id,password_hash FROM platform_user WHERE qq=?',qq).first();
      const [salt,expected]=(user?.password_hash??('0'.repeat(32)+':'+ '0'.repeat(128))).split(':');
      const actual=await derive(password,salt,64);
      if(!user||!timingSafeEqual(actual,Buffer.from(expected,'hex'))) fail(401,'QQ 号或密码错误。');
      return newSession(request,env,user.id,remember===true,user.password_hash);
    }
    const {name,key}=normalizeNickname(nickname);
    if (legacy !== undefined) fail(400,'旧站口令入口已关闭。');
    const id=randomBytes(32).toString('hex');
    const passwordHash=await hashPlatformPassword(password);
    const occupied=new Set(sql(env,'SELECT uid FROM platform_user').all().results.map(row=>row.uid));
    const uid=name==='阴雨天'?8888:allocateUid(occupied);
    const result=await sql(env,`INSERT INTO platform_user(id,qq,nickname,nickname_key,password_hash,legacy_token,organizer,uid)
      SELECT ?,?,?,?,?,NULL,0,? WHERE NOT EXISTS (SELECT 1 FROM registration WHERE qq=?)
      ON CONFLICT DO NOTHING`,id,qq,name,key,passwordHash,uid,qq).run();
    if(!result.meta.changes)fail(409,'QQ 或昵称已被使用。如需找回旧报名，请联系主办。');
    return newSession(request,env,id,remember===true);
  }
  const user=await platformIdentity(request,env);
  if(!user) fail(401,'请先登录平台账号。');
  if(route==='nickname'&&request.method==='POST'){
    const {nickname}=await readBody(request);
    const {name,key}=normalizeNickname(nickname);
    if(key==='阴雨天'&&user.uid!==8888)fail(409,'该昵称已被保留。');
    const result=await sql(env,`UPDATE platform_user SET nickname=?,nickname_key=? WHERE id=?
      AND NOT EXISTS(SELECT 1 FROM platform_user WHERE nickname_key=? AND id<>?)`,name,key,user.id,key,user.id).run();
    if(!result.meta.changes)fail(409,'该昵称已被使用。');
    return {user:sessionUser({...user,nickname:name})};
  }
  if(route==='avatar'&&request.method==='POST'){
    const {avatar}=await readBody(request);
    if(avatar!==null){
      if(typeof avatar!=='string'||avatar.length>190000||!/^[A-Za-z0-9+/]+={0,2}$/.test(avatar))fail(400,'头像格式或大小无效。');
      const png=Buffer.from(avatar,'base64');
      if(png.length<45||png.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||png.toString('ascii',12,16)!=='IHDR'
        ||[png.readUInt32BE(16),png.readUInt32BE(20)].some(n=>n<1||n>256))fail(400,'请上传有效的小尺寸图片。');
    }
    await sql(env,'UPDATE platform_user SET avatar=? WHERE id=?',avatar,user.id).run();
    return {ok:true};
  }
  if(request.method==='GET'&&/^avatar\/[0-9]{4,14}$/.test(route)){
    const row=await sql(env,'SELECT avatar FROM platform_user WHERE uid=?',Number(route.slice(7))).first();
    if(!row?.avatar)fail(404,'暂无头像。');
    return new Response(Buffer.from(row.avatar,'base64'),{headers:{'Content-Type':'image/png','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  }
  if(route==='grant-judge'&&request.method==='POST') {
    if(user.role!=='admin')fail(403,'仅主办可以授权评委。');
    const {qq}=await readBody(request);
    if(!isQQ(qq))fail(400,'请输入有效的评委 QQ。');
    const target=await sql(env,`SELECT COALESCE(legacy_token,id) AS token,nickname,organizer FROM platform_user WHERE qq=?`,qq).first();
    if(!target||target.organizer)fail(409,'只能给已注册的非主办账号授权。');
    const result=await sql(env,`INSERT INTO account(token,role,name) SELECT ?,'judge',?
      WHERE NOT EXISTS (SELECT 1 FROM registration WHERE token=?)
      AND NOT EXISTS (SELECT 1 FROM contest_member m JOIN platform_user u ON m.user_id=u.id WHERE u.qq=?) ON CONFLICT DO NOTHING`,
      target.token,target.nickname,target.token,qq).run();
    if(!result.meta.changes)fail(409,'该账号已有权限、已报名参赛，或与旧评委名称重复。');
    return {ok:true};
  }
  if(route==='chat'&&request.method==='GET') {
    const rawBefore = new URL(request.url).searchParams.get('before');
    const before = rawBefore === null ? Number.MAX_SAFE_INTEGER : Number(rawBefore);
    if (!Number.isSafeInteger(before) || before < 1) fail(400, '消息游标无效。');
    const {results}=await sql(env,`SELECT * FROM (
      SELECT c.id,CASE WHEN r.msg_id IS NULL THEN c.body ELSE '[已撤回]' END AS body,
        r.msg_id IS NOT NULL AS recalled,c.posted,u.nickname,u.uid,u.xp,u.avatar IS NOT NULL AS hasAvatar
      FROM platform_chat c JOIN platform_user u ON u.id=c.user_id
      LEFT JOIN chat_message_recall r ON r.scope='public' AND r.msg_id=c.id
      WHERE c.id<? ORDER BY c.id DESC LIMIT 81) ORDER BY id`, before).all();
    return {messages:results.slice(-80).map(({xp,...row})=>({...row,level:level({...row,xp})})),hasMore:results.length>80};
  }
  if(route==='chat'&&request.method==='POST') {
    const {body}=await readBody(request);
    const text=typeof body==='string' ? chatText(body) : '';
    if(!text.trim()||text.length>500) fail(400,'消息须为 1–500 字。');
    const now=Date.now();
    const dayStart=Math.floor((now+8*3600000)/day)*day-8*3600000;
    const [result]=await env.DB.withSession().batch([
      sql(env,`INSERT INTO platform_chat(user_id,body,posted)
        SELECT ?,?,? WHERE NOT EXISTS (SELECT 1 FROM platform_chat WHERE user_id=? AND posted>?)`,user.id,body.trim(),now,user.id,now-2000),
      sql(env,`UPDATE platform_user SET xp=xp+5 WHERE id=? AND changes()=1
        AND (SELECT COUNT(*) FROM platform_chat WHERE user_id=? AND posted>=?)<=20`,user.id,user.id,dayStart),
    ]);
    if(!result.meta.changes)fail(429,'发言太快了，请稍后再试。');
    return {ok:true};
  }
  fail(404,'页面不存在。');
}
