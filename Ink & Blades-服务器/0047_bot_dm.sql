-- 每个用户仅保留最新一条待回复消息，连续短句合并处理。
CREATE TABLE bot_dm_pending(sender TEXT PRIMARY KEY, msg INTEGER NOT NULL UNIQUE);
