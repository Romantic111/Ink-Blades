import { openDesign } from './open-design.mjs';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import site, { advanceCompletedMatches } from './site.mjs';
import { backfillProfiles, platformIdentity } from './platform.mjs';
import { backfillGroupNumbers } from './group-chat.mjs';
import { chatEnhancementsApi } from './chat-enhancements.mjs';
import { plazaEnhancementsApi } from './plaza-enhancements.mjs';
import { momentsApi } from './moments-api.mjs';
import { checkModerationGuard, platformExpansionApi } from './platform-expansion.mjs';
import { clientUpdaterApi, serveUnifiedWebUi } from './client-updater.mjs';
import { startDaqiaoBot } from './ai-bot.mjs';

const directory = process.env.TRID_DATA || './data';
mkdirSync(directory, { recursive: true });
const connection = new DatabaseSync(join(directory, 'competition.sqlite'));
connection.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
connection.exec('CREATE TABLE IF NOT EXISTS migration (name TEXT PRIMARY KEY);');
for (const name of ['0000_review.sql','0001_registration.sql','0002_game.sql','0003_map_version.sql','0004_matches.sql','0005_action_rules.sql','0006_switch_tasks.sql','0007_platform.sql','0008_profile.sql','0009_field_actions.sql','0010_complete_rules.sql','0011_teams_social.sql','0012_recruitment.sql','0013_community_feed.sql','0014_social_community.sql','0015_group_chat.sql','0016_columns.sql','0017_chat_inbox.sql','0018_group_profile_contacts.sql','0019_chat_enhancements.sql','0020_plaza_enhancements.sql','0021_chat_attachments.sql','0022_game_round_automation.sql','0023_first_task_revision.sql','0024_question_revision.sql','0025_platform_expansion.sql','0026_moderator_roles.sql','0027_password_recovery.sql','0028_season_jingqi_and_s2.sql','0029_archive_card_fields.sql','0030_archive_skills_json.sql','0031_archive_normalize_hp.sql','0032_archive_round_labels.sql','0033_archive_supplement_entries.sql','0034_archive_card_images_entries.sql','0035_submission_card_fields.sql','0036_round_extra_submission_fields.sql','0037_reopen_uid_9417_9145_edit.sql','0038_ai_bot_settings.sql','0039_submission_deadlines.sql','0040_plaza_featured_sections.sql','0041_community_tools.sql','0042_archive_source.sql','0043_hub.sql','0044_event_requests.sql','0045_diy_reactions_and_xp.sql','0046_submission_time.sql','0047_bot_dm.sql','0048_workshop.sql','0049_workshop_versions.sql','0050_revive_tianren_and_archive_rounds.sql','0051_match_merge.sql','0052_open_design.sql','0053_open_design_prize.sql','0054_portfolio_custom_faction.sql','0055_open_design_score_comment.sql']) {
  const content = readFileSync(new URL(name, import.meta.url),'utf8');
  connection.exec('BEGIN IMMEDIATE');
  try {
    if (!connection.prepare('SELECT 1 FROM migration WHERE name=?').get(name)) {
      connection.exec(content);
      connection.prepare('INSERT INTO migration VALUES (?)').run(name);
    }
    connection.exec('COMMIT');
  } catch (error) {
    connection.exec('ROLLBACK');
    throw error;
  }
}
connection.exec('BEGIN IMMEDIATE');
try { backfillProfiles(connection); backfillGroupNumbers(connection); connection.exec('COMMIT'); }
catch(error) { connection.exec('ROLLBACK'); throw error; }
const daqiaoBot = startDaqiaoBot(connection, process.env);
const session = {
  backupMerge() {
    const path=join(directory,'before-merge-'+Date.now()+'.sqlite');
    connection.prepare('VACUUM INTO ?').run(path);
  },
  prepare(query) {
    const statement = connection.prepare(query);
    return {
      bind(...args) {
        return {
          first: () => statement.get(...args),
          all: () => ({results:statement.all(...args)}),
          run: () => ({meta:statement.run(...args)}),
        };
      },
    };
  },
  batch(statements) {
    return this.transaction(()=>statements.map(statement=>statement.run()));
  },
  transaction(callback) {
    connection.exec('BEGIN IMMEDIATE');
    try {
      const results=callback();
      connection.exec('COMMIT');
      return results;
    } catch(error) {
      connection.exec('ROLLBACK');
      throw error;
    }
  },
};
const environment={DB:{withSession:()=>session}};
let advancingRounds=false;
setInterval(async ()=>{
  if(advancingRounds)return;
  advancingRounds=true;
  try{await advanceCompletedMatches(session);}
  catch(error){console.error('检查自动推进场次失败',error.message);}
  finally{advancingRounds=false;}
},3000).unref();

// CORS 白名单（支持 Tauri 桌面/移动端与本地开发调试）
const extraOrigins = (process.env.TRID_CORS_ORIGINS || '')
  .split(',')
  .map(v => v.trim())
  .filter(Boolean);

function isAllowedOrigin(origin) {
  if (!origin) return false;
  if (
    origin === 'tauri://localhost' ||
    origin === 'http://tauri.localhost' ||
    origin === 'https://tauri.localhost' ||
    origin === 'https://sjd-action.top' ||
    origin === 'https://8.137.193.142' ||
    extraOrigins.includes(origin)
  ) {
    return true;
  }
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(origin);
}

function buildCorsHeaders(origin) {
  if (!isAllowedOrigin(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-SJD-Request',
    'Access-Control-Max-Age': '86400',
  };
}

// 接口基础速率限制中间件（滑动窗口，防止异常刷接口）
const rateBuckets = new Map();
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = Math.max(60, Number(process.env.TRID_RATE_LIMIT || 600));

function checkRateLimit(incoming, pathname) {
  if (!pathname.startsWith('/api/') && !pathname.startsWith('/review/api/')) return true;
  const now = Date.now();
  if (rateBuckets.size > 4096) {
    for (const [key, item] of rateBuckets) {
      if (item.resetAt <= now) rateBuckets.delete(key);
    }
  }
  const forwarded = incoming.headers['x-forwarded-for'];
  const clientIp = (typeof forwarded === 'string' ? forwarded.split(',').at(-1)?.trim() : '') || incoming.socket?.remoteAddress || 'local';
  const bucket = rateBuckets.get(clientIp);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(clientIp, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  if (bucket.count >= RATE_LIMIT) return false;
  bucket.count += 1;
  return true;
}

function writeResponseHeaders(outgoing, responseHeaders, corsHeaders) {
  for (const [key, value] of responseHeaders.entries()) {
    if (key.toLowerCase() === 'set-cookie') continue;
    outgoing.setHeader(key, value);
  }
  const cookies = typeof responseHeaders.getSetCookie === 'function'
    ? responseHeaders.getSetCookie()
    : (responseHeaders.get('set-cookie') ? [responseHeaders.get('set-cookie')] : []);
  if (cookies.length) {
    outgoing.setHeader('Set-Cookie', cookies);
  }
  for (const [key, value] of Object.entries(corsHeaders)) {
    if (key === 'Vary') {
      const existing = outgoing.getHeader('Vary');
      if (existing) {
        const list = String(existing).split(',').map(s => s.trim()).filter(Boolean);
        if (!list.includes('Origin')) outgoing.setHeader('Vary', [...list, 'Origin'].join(', '));
      } else {
        outgoing.setHeader('Vary', 'Origin');
      }
      continue;
    }
    outgoing.setHeader(key, value);
  }
}

const enableAccessLog = process.env.TRID_LOG === '1';
const disableLegacyUi = process.env.TRID_DISABLE_LEGACY_UI === '1' || process.env.TRID_DISABLE_LEGACY_UI === 'true';

const legacyRetiredHtml = [
  '<!doctype html>',
  '<html lang="zh-CN">',
  '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
  '<title>Ink & Blades</title></head>',
  '<body style="font-family:system-ui,sans-serif;max-width:560px;margin:48px auto;padding:0 16px;line-height:1.6;">',
  '<h2>Ink &amp; Blades 旧版网页前端已下线</h2>',
  '<p>服务端已切换为纯 API 模式，请使用 Ink &amp; Blades Windows / Android 客户端访问。</p>',
  '</body></html>',
].join('');

const server=createServer(async(incoming,outgoing)=>{
  const startedAt = Date.now();
  const origin = typeof incoming.headers.origin === 'string' ? incoming.headers.origin : '';
  const corsHeaders = buildCorsHeaders(origin);
  try {
    const method=incoming.method || 'GET';
    const url=new URL(incoming.url,'https://sjd-action.top');
    if(url.origin!=='https://sjd-action.top'){outgoing.writeHead(400).end();return;}

    if (method === 'OPTIONS') {
      outgoing.writeHead(204, corsHeaders).end();
      if (enableAccessLog) console.log(`[OPTIONS] ${url.pathname} 204 ${Date.now() - startedAt}ms`);
      return;
    }

    if (url.pathname === '/health' && (method === 'GET' || method === 'HEAD')) {
      const payload = JSON.stringify({
        ok: true,
        service: 'ink-blades',
        version: '1.0.0',
        legacyUiEnabled: !disableLegacyUi,
      });
      outgoing.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        ...corsHeaders,
      });
      outgoing.end(method === 'HEAD' ? undefined : payload);
      return;
    }

    if (
      disableLegacyUi &&
      !url.pathname.startsWith('/api/') &&
      !url.pathname.startsWith('/review/api/') &&
      !url.pathname.startsWith('/client-hot') &&
      !url.pathname.startsWith('/downloads/')
    ) {
      const acceptsJson = String(incoming.headers.accept || '').includes('application/json');
      if (acceptsJson) {
        outgoing.writeHead(410, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          ...corsHeaders,
        }).end(JSON.stringify({
          error: '旧版网页前端已下线，请使用 Ink & Blades 客户端访问。',
          code: 'LEGACY_UI_DISABLED',
        }));
      } else {
        outgoing.writeHead(410, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          ...corsHeaders,
        }).end(legacyRetiredHtml);
      }
      if (enableAccessLog) console.log(`[${method}] ${url.pathname} 410 ${Date.now() - startedAt}ms`);
      return;
    }

    if (!checkRateLimit(incoming, url.pathname)) {
      const payload = JSON.stringify({ error: '请求过于频繁，请稍后重试。' });
      outgoing.writeHead(429, {
        'Content-Type': 'application/json; charset=utf-8',
        'Retry-After': '60',
        ...corsHeaders,
      }).end(payload);
      if (enableAccessLog) console.log(`[${method}] ${url.pathname} 429 ${Date.now() - startedAt}ms`);
      return;
    }

    const request=new Request(url,{
      method,headers:incoming.headers,
      ...(['GET','HEAD'].includes(method)?{}:{body:Readable.toWeb(incoming),duplex:'half'}),
    });
    const actor=url.pathname.startsWith('/api/')||url.pathname.startsWith('/review/api/')?await platformIdentity(request,environment):null;
    if(actor){
      const now=Date.now();
      connection.prepare('INSERT OR REPLACE INTO ib_activity VALUES(?,?)').run(actor.uid,now);

      if(actor.role!=='admin'&&connection.prepare("SELECT 1 FROM ib_item WHERE kind='policy' AND json_extract(extra,'$.maintenance')=1").get()&&!['/api/platform/session','/api/platform/logout','/api/platform/login'].includes(url.pathname)){
        outgoing.writeHead(503,{'Content-Type':'application/json',...corsHeaders});outgoing.end(JSON.stringify({error:'平台维护中，请稍后再试'}));return;
      }
    }
    const modBlockRes = await checkModerationGuard(session, request, environment, url.pathname);
    const isExpansionRoute =
      url.pathname.startsWith('/api/account/') ||
      url.pathname.startsWith('/api/notifications/center') ||
      url.pathname === '/api/search' ||
      url.pathname.startsWith('/api/portfolio') ||
      url.pathname === '/api/seasons' ||
      url.pathname.startsWith('/api/seasons/') ||
      url.pathname === '/api/announcements' ||
      url.pathname.startsWith('/api/admin/');
    const isSpecialRoute =
      url.pathname.startsWith('/api/') ||
      url.pathname.startsWith('/review') ||
      url.pathname === '/client-hot' ||
      url.pathname.startsWith('/client-hot/') ||
      url.pathname === '/downloads' ||
      url.pathname.startsWith('/downloads/');
    const unifiedWebRes = isSpecialRoute ? null : await serveUnifiedWebUi(request, url);
    const response = modBlockRes
      ? modBlockRes
      : unifiedWebRes
      ? unifiedWebRes
      : url.pathname === '/api/client/update' ||
          url.pathname === '/client-hot' ||
          url.pathname.startsWith('/client-hot/') ||
          url.pathname === '/downloads' ||
          url.pathname.startsWith('/downloads/')
        ? await clientUpdaterApi(request, url)
        : isExpansionRoute
          ? await platformExpansionApi(session, request, environment, url)
          : url.pathname.startsWith('/api/chat/')
            ? await chatEnhancementsApi(session, request, environment, url)
            : url.pathname.startsWith('/api/plaza/')
              ? await plazaEnhancementsApi(session, request, environment, url)
              : url.pathname.startsWith('/api/moments/')
                ? await momentsApi(session, request, environment, url)
                : await site.fetch(request, environment);
    if(actor&&method!=='GET')connection.prepare('INSERT INTO ib_access(uid,path,status,created) VALUES(?,?,?,?)').run(actor.uid,url.pathname.slice(0,140),response.status,Date.now());
    writeResponseHeaders(outgoing, response.headers, corsHeaders);
    outgoing.statusCode = response.status;
    if(response.body)Readable.fromWeb(response.body).pipe(outgoing);
    else outgoing.end();
    if (enableAccessLog) console.log(`[${method}] ${url.pathname} ${response.status} ${Date.now() - startedAt}ms`);
  } catch(error) {
    console.error(error.message);
    if(!outgoing.headersSent)outgoing.writeHead(500, corsHeaders);
    outgoing.end();
  }
});
const listenHost = process.env.TRID_HOST || '127.0.0.1';
function drawOpenDesign(){
  try { openDesign(session); }
  catch(error) { console.error('跨局大比抽题失败',error.message); }
}
drawOpenDesign();
setInterval(drawOpenDesign, 30000).unref();
server.listen(Number(process.env.TRID_PORT || 8765), listenHost, () => console.log('Local origin ready', listenHost, server.address().port));
