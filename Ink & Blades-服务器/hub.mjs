import {callDeepSeek} from './ai-bot.mjs';
import {awardCommunityXp} from './diy-xp.mjs';
import {existsSync,writeFileSync} from 'node:fs';
import {freemem,totalmem} from 'node:os';
const requireOk=(ok,message='参数无效',status=400)=>{if(!ok)throw Object.assign(Error(message),{status})};
const string=(v,max=100,required=false)=>{
  requireOk(typeof v==='string'&&v.length<=max&&(!required||v.trim()),'请检查必填项及字数');
  return v.trim();
};
const parse=r=>r?{...r,extra:JSON.parse(r.extra)}:null;
const flagsPublic=({noAI,noWorks,noTopics,maintenance})=>({noAI,noWorks,noTopics,maintenance});
const day=86400000;
const prompts=['用一个技能表现声东击西','设计一名没有主动技能的辅助武将','让弃牌成为一次有代价的选择','为冷门历史人物设计觉醒技','以天气为主题设计锦囊','设计一名能改变距离的武将','用牌的花色表现人物性格','设计一名与装备互动的武将','设计一个不造成伤害的限定技'];
export function hub(db,user,b){
 const uid=user.uid,admin=user.role==='admin',now=Date.now(),op=b.action,t=Number(b.target)||0;
 const q=(s,...p)=>db.prepare(s).bind(...p),get=(...a)=>q(...a).first(),all=(...a)=>q(...a).all().results,run=(...a)=>q(...a).run().meta;
 const find=(kind,owner=uid,target=0)=>parse(get('SELECT * FROM ib_item WHERE kind=? AND owner=? AND target=?',kind,owner,target));
 const item=parse(get('SELECT * FROM ib_item WHERE id=?',t));
 const policy=find('policy',0)?.extra||{},rights=find('grant',0,uid)?.extra||{};
 const can=k=>admin||rights[k]===true;
 const allowed=(ok)=>requireOk(ok,'没有操作权限',403);
 const save=(kind,owner,target,title,body='',extra={})=>{
   const args=[kind,owner,target,title,body,JSON.stringify(extra),now,now];
   return run(`INSERT INTO ib_item(kind,owner,target,title,body,extra,created,updated) VALUES(?,?,?,?,?,?,?,?)
   ON CONFLICT DO UPDATE SET title=excluded.title,body=excluded.body,extra=excluded.extra,updated=excluded.updated`,...args).lastInsertRowid;
 };
 const person=n=>get('SELECT uid,nickname FROM platform_user WHERE uid=?',n);
 const blocked=(a,c)=>get("SELECT 1 FROM ib_item WHERE kind='block' AND ((owner=? AND target=?) OR (owner=? AND target=?))",a,c,c,a);
 const publicKinds=['work','poll','bounty','invite','share','daily'];
 const visible=item&&publicKinds.includes(item.kind)&&!blocked(uid,item.owner);
 const flags=(keys)=>Object.fromEntries(keys.map(k=>[k,b[k]===true]));
 const title=string(b.title??'',100),body=string(b.body??'',12000),tag=string(b.tag??'',100);
 const limited=()=>requireOk(get("SELECT count(*) n FROM ib_item WHERE owner=? AND created>?",uid,now-60000).n<40,'操作太频繁，请稍后再试',429);
 if(op!=='list')limited();
 if(op==='list'){
   const target=b.uid||uid;
   const cards=all(`SELECT i.*,u.nickname FROM ib_item i LEFT JOIN platform_user u ON u.uid=i.owner
     WHERE (kind IN ('work','poll','bounty','invite','share','daily','weekly','review','comment','vote','notice','bot')
     OR (kind='wall' AND target=?) OR (kind='profile' AND owner=?)
     OR (owner=? AND kind IN ('draft','block','save','ticket','friend','application'))
     OR (target=? AND kind IN ('friend','application')) OR (kind='ticket' AND ?))
     AND NOT EXISTS(SELECT 1 FROM ib_item x WHERE x.kind='block' AND ((x.owner=? AND x.target=i.owner) OR (x.target=? AND x.owner=i.owner)))
     ORDER BY i.updated DESC LIMIT 2000`,target,target,uid,uid,+can('tickets'),uid,uid).map(parse);
   const year=new Date(now+28800000).getUTCFullYear(),start=Date.UTC(year,0,1)-28800000;
   const profile=person(target);
   const stats=all("SELECT kind,count(*) n FROM ib_item WHERE owner=? AND created>=? AND kind IN ('work','review','comment','daily') GROUP BY kind",target,start);
   const history=all(`SELECT c.title,c.deadline,ROUND(AVG(g.points),2) score FROM custom_entry e JOIN custom_event c ON c.id=e.event JOIN platform_user u ON u.id=e.author LEFT JOIN custom_grade g ON g.entry=e.id WHERE u.uid=? AND c.published=1 GROUP BY e.id ORDER BY c.deadline DESC`,target);
   const ledger=target===uid?all('SELECT round,reason,delta,balance FROM game_cash_log WHERE player=? ORDER BY id DESC LIMIT 100',user.token):[];
   const shared=all(`SELECT c.title,c.deadline,ROUND(AVG(g.points),2) score FROM ib_event i JOIN custom_event c ON c.id=i.event JOIN json_each(i.config,'$.groups') j JOIN platform_user u ON u.uid=json_extract(j.value,'$[0]') JOIN custom_entry e ON e.author=u.id AND e.event=c.id JOIN custom_grade g ON g.entry=e.id WHERE c.published=1 AND json_extract(i.config,'$.mode')='团队赛' AND u.uid<>? AND EXISTS(SELECT 1 FROM json_each(j.value) WHERE value=?) GROUP BY e.id`,target,target);
   history.push(...shared);
   const matches=all(`SELECT * FROM (SELECT a.round,a.general_name name,u.uid,SUM(s.base) score,RANK() OVER(PARTITION BY a.round ORDER BY SUM(s.base) DESC) position FROM assignment a JOIN game_round r ON a.round=r.id JOIN score s ON s.code=a.code JOIN platform_user u ON COALESCE(u.legacy_token,u.id)=a.player WHERE r.phase IN ('settled','finished') GROUP BY a.code) WHERE uid=? ORDER BY round DESC`,target);
   const calendar=all('SELECT id,title,deadline,published FROM custom_event ORDER BY deadline DESC');
   const today=Math.floor((now+28800000)/day);
   const bookmarks=all(`SELECT p.id,p.body,u.nickname,COALESCE(i.title,'默认收藏') folder FROM feed_bookmark f JOIN feed_post p ON p.id=f.post_id JOIN platform_user u ON u.id=p.author LEFT JOIN ib_item i ON i.kind='bookmark' AND i.target=p.id AND i.owner=? WHERE f.author=? AND p.scope='blog' AND NOT EXISTS(SELECT 1 FROM ib_item x WHERE x.kind='block' AND x.owner=? AND x.target=u.uid) ORDER BY f.created_at DESC LIMIT 200`,uid,user.id,uid);
   return {bookmarks,cards,uid,admin,profile,rights,policy:admin?policy:flagsPublic(policy),memory:find("config")?.body||"",stats,history,matches,calendar,ledger,year,today,prompt:prompts[today%prompts.length]};
 }
 if(op==='versions'){
   allowed(item?.owner===uid&&['draft','work'].includes(item.kind));
   return {versions:all("SELECT * FROM ib_item WHERE kind='version' AND target=? AND owner=? ORDER BY id DESC LIMIT 50",t,uid).map(parse)};
 }
 if(op==='maintenance'){
   allowed(admin&&existsSync('/etc/ink-web-operations'));
   requireOk(['update','backup','rollback'].includes(title)&&b.confirm===title);
   writeFileSync('/var/lib/sjd-action/.ink-'+title,'',{flag:'wx',mode:0o600});
   return xpAwarded?{ok:true,xpAwarded}:{ok:true};
 }
 if(op==='ops'){
   allowed(can('monitor'));
   const counts=get('SELECT COUNT(*) active,SUM(seen>?) online FROM ib_activity WHERE seen>?',now-300000,now-day);
   return {enabled:admin&&existsSync('/etc/ink-web-operations'),counts,uptime:Math.floor(process.uptime()),memory:Math.round((1-freemem()/totalmem())*100),
    calls:all("SELECT model,COUNT(*) n,SUM(input) ip,SUM(output) op FROM ib_calls WHERE created>? GROUP BY model",now-30*day),
    logs:all('SELECT * FROM ib_access ORDER BY id DESC LIMIT 80'),
    grants:admin?all("SELECT target,extra FROM ib_item WHERE kind='grant'"):[]};
 }
 if(op==='assist'){
   allowed(!policy.noAI);
   requireOk(process.env.DEEPSEEK_API_KEY,'未配置模型密钥');
   requireOk(body&&body.length<=6000,'请输入 1 至 6000 字');
   requireOk(!get("SELECT 1 FROM ib_item WHERE kind='request' AND owner=? AND created>?",uid,now-30000),'每 30 秒可提问一次',429);
   save('request',uid,0,'模型请求');
   const bot=find('bot',0,t);
   const memory=find('config',uid)?.body||'';
   const interactions=get("SELECT COUNT(*) n FROM ib_item WHERE owner=? AND kind='request'",uid).n;
   const prompt='这是与用户的第 '+interactions+' 次交流，按熟悉度调整语气，不能编造共同经历。'+(bot?.body||'你是三国杀设计评审。检查技能时机、循环、歧义和强度，给出修改示例。')+'\n参考资料：'+(policy.knowledge||'')+'\n用户自愿提供的喜好：'+memory;
   const context=Array.isArray(b.history)?b.history.slice(-6).map(x=>({role:x.role==='assistant'?'assistant':'user',content:string(x.content,6000)})):[];
   return callDeepSeek([{role:'system',content:prompt},...context,{role:'user',content:body}],{apiKey:process.env.DEEPSEEK_API_KEY,baseUrl:process.env.DEEPSEEK_BASE_URL||'https://api.deepseek.com',model:bot?.extra.model||process.env.DEEPSEEK_MODEL||'deepseek-chat',maxTokens:700,usage:db}).then(answer=>({answer}));
 }
 return db.transaction(()=>{
  let xpAwarded=0;
  if(['work','draft'].includes(op)){
    allowed(!policy.noWorks||admin);
    requireOk(op==='draft'||(title&&body),'请填写武将名与设计正文');
    const extra={tag,faction:string(b.faction||'',12)};
    if(t){
      allowed(item?.owner===uid&&['draft','work'].includes(item.kind)&&!(item.kind==='work'&&op==='draft'));
      requireOk(item.updated===b.updated,'内容已变化，请重新载入',409);
      save('version',uid,t,item.title,item.body,item.extra);
      run("DELETE FROM ib_item WHERE kind='version' AND target=? AND id NOT IN (SELECT id FROM ib_item WHERE kind='version' AND target=? ORDER BY id DESC LIMIT 50)",t,t);
      run('UPDATE ib_item SET kind=?,title=?,body=?,extra=?,updated=? WHERE id=?',op,title,body,JSON.stringify(extra),now,t);
    }
    return {id:t||save(op,uid,0,title,body,extra),updated:now};
  }
  if(['poll','bounty','invite','daily','share'].includes(op)){
    allowed(!policy.noTopics||admin);
    requireOk(title&&body,'请填写标题和正文');
    const options=op==='poll'?[...new Set(body.split('\n').map(x=>x.trim()).filter(Boolean))]:[];
    if(op==='poll')requireOk(options.length>=2&&options.length<=12,'投票需 2 至 12 个不同选项');
    if(op==='share')allowed(visible&&item.kind==='work');
    save(op,uid,op==='share'?t:0,title,body,{options,tag});
    if(op==='daily'){
      const todayKey=String(Math.floor((now+28800000)/day));
      const res=awardCommunityXp(db,{userId:user.id,kind:'daily',refKey:todayKey,xp:10,now});
      xpAwarded=res.xp;
    }
  }else if(['review','vote','save','comment','weekly'].includes(op)){
    allowed(visible);
    if(op==='review'){
      allowed(item.kind==='work'&&item.owner!==uid);
      requireOk(Array.isArray(b.marks)&&b.marks.length===4&&b.marks.every(n=>Number.isInteger(n)&&n>0&&n<=5));
      save(op,uid,t,'评鉴',body,{marks:b.marks});
      if(Array.from(body).length>=30){
        const res=awardCommunityXp(db,{userId:user.id,kind:'review',refKey:String(t),xp:8,now});
        xpAwarded=res.xp;
      }
    }else if(op==='vote'){
      requireOk(item.kind==='poll'&&item.extra.options.includes(title));
      save(op,uid,t,title);
    }else if(op==='weekly'){
      allowed(can('curate')&&item.kind==='work');
      save(op,0,t,'每周佳作','',{week:Math.floor((now+28800000+3*day)/(7*day))});
    }else if(op==='save')save(op,uid,t,title||'默认收藏');
    else {requireOk(body);save(op,uid,t,'回复',body)}
  }else if(['wall','block','friend'].includes(op)){
    requireOk(person(t)&&t!==uid,'请输入其他用户的有效 UID');
    if(op==='block')save(op,uid,t,person(t).nickname);
    else{
      allowed(!blocked(uid,t));
      if(op==='wall'){requireOk(body&&body.length<=500);save(op,uid,t,'留言',body)}
      else {requireOk(['师徒','搭档','合作'].includes(title));save(op,uid,t,title,body,{to:person(t).nickname})}
    }
  }else if(op==='accept'){
    allowed(item?.kind==='friend'&&item.target===uid&&!blocked(uid,item.owner));
    run("UPDATE ib_item SET extra=json_set(extra,'$.accepted',1) WHERE id=?",t);
  }else if(op==='bookmark'){
    allowed(get('SELECT 1 FROM feed_bookmark WHERE post_id=? AND author=?',t,user.id));
    save(op,uid,t,title||'默认收藏');
  }else if(op==='profile'){
    requireOk(!body||/^(https:\/\/|\/[^/])/.test(body)&&body.length<1000,'请填写 HTTPS 图片地址');
    save(op,uid,0,title,body,{frame:tag});
  }else if(op==='config'){
    requireOk(body.length<=300);save(op,uid,0,'偏好',body);
  }else if(op==='ticket'){
    requireOk(title&&body);save(op,uid,0,title,body);
  }else if(op==='reply'){
    allowed(can('tickets')&&item?.kind==='ticket');requireOk(body);
    run("UPDATE ib_item SET extra=json_object('reply',?),updated=? WHERE id=?",body,now,t);
  }else if(op==='delete'){
    allowed(item&&((item.owner===uid&&['comment','wall','draft','work','review','block','save','friend','ticket','invite','bounty','poll','daily','share'].includes(item.kind))||
      (['friend','wall'].includes(item.kind)&&item.target===uid)||(can('curate')&&['weekly','comment','wall'].includes(item.kind))||(admin&&item.kind==='bot')));
    if(publicKinds.includes(item.kind)||item.kind==='draft')run("DELETE FROM ib_item WHERE target=? AND kind IN ('version','review','comment','vote','save','weekly','share')",t);
    run('DELETE FROM ib_item WHERE id=?',t);
  }else if(op==='policy'){
    allowed(admin);save(op,0,0,'设置','',{...flags(['noWorks','noTopics','noAI','maintenance']),knowledge:string(body,6000),price:string(tag,100),stickers:string(title,100)});
  }else if(op==='grant'){
    allowed(admin&&person(t));save(op,0,t,'权限','',flags(['monitor','curate','tickets']));
  }else if(op==='bot'){
    allowed(admin);requireOk(t>0&&Number.isInteger(t)&&t<=20&&body&&title&&tag);
    save(op,0,t,title,string(body,2000),{model:tag,avatar:string(b.avatar||'',200)});
  }else requireOk(false,'未知操作');
  return xpAwarded?{ok:true,xpAwarded}:{ok:true};
 });
}
