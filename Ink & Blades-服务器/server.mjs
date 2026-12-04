import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import site from './site.mjs';
import { backfillProfiles } from './platform.mjs';
import { backfillGroupNumbers } from './group-chat.mjs';
import { startDaqiaoBot } from './ai-bot.mjs';

const directory = process.env.TRID_DATA || './data';
mkdirSync(directory, { recursive: true });
const connection = new DatabaseSync(join(directory, 'competition.sqlite'));
connection.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
connection.exec('CREATE TABLE IF NOT EXISTS migration (name TEXT PRIMARY KEY);');
for (const name of ['0000_review.sql','0001_registration.sql','0002_game.sql','0003_map_version.sql','0004_matches.sql','0005_action_rules.sql','0006_switch_tasks.sql','0007_platform.sql','0008_profile.sql','0009_field_actions.sql','0010_complete_rules.sql','0011_teams_social.sql','0012_recruitment.sql','0013_community_feed.sql','0014_social_community.sql','0015_group_chat.sql','0016_columns.sql','0017_chat_inbox.sql','0018_group_profile_contacts.sql']) {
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
const server=createServer(async(incoming,outgoing)=>{
  try {
    const method=incoming.method;
    const url=new URL(incoming.url,'https://sjd-action.top');
    if(url.origin!=='https://sjd-action.top'){outgoing.writeHead(400).end();return;}
    const request=new Request(url,{
      method,headers:incoming.headers,
      ...(['GET','HEAD'].includes(method)?{}:{body:Readable.toWeb(incoming),duplex:'half'}),
    });
    const response=await site.fetch(request,environment);
    outgoing.writeHead(response.status,Object.fromEntries(response.headers));
    if(response.body)Readable.fromWeb(response.body).pipe(outgoing);
    else outgoing.end();
  } catch(error) {
    console.error(error.message);
    if(!outgoing.headersSent)outgoing.writeHead(500);
    outgoing.end();
  }
});
server.listen(Number(process.env.TRID_PORT || 8765),'127.0.0.1',()=>console.log('Local origin ready',server.address().port));




