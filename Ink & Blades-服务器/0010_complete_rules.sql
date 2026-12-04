ALTER TABLE game_player ADD COLUMN priority INTEGER;
ALTER TABLE game_player ADD COLUMN carried REAL;
UPDATE game_player SET carried=cash WHERE withdrawn_round IS NOT NULL;
CREATE TABLE game_drop_request (round INTEGER NOT NULL, player TEXT NOT NULL, PRIMARY KEY(round,player));
CREATE TABLE game_drop_winner (match_id INTEGER PRIMARY KEY, round INTEGER NOT NULL, player TEXT NOT NULL);
CREATE TABLE game_heart_entry (code TEXT PRIMARY KEY);
CREATE TABLE game_heart_candidate (round INTEGER NOT NULL, player TEXT NOT NULL, base REAL NOT NULL, priority INTEGER NOT NULL, PRIMARY KEY(round,player));
CREATE TABLE game_heart_winner (id INTEGER PRIMARY KEY CHECK(id=1), round INTEGER NOT NULL, player TEXT NOT NULL);
CREATE TABLE game_appeal (id INTEGER PRIMARY KEY, player TEXT NOT NULL, match_id INTEGER NOT NULL, round INTEGER NOT NULL, kind TEXT NOT NULL, body TEXT NOT NULL, reply TEXT, accepted INTEGER);
CREATE TABLE game_publication (id INTEGER PRIMARY KEY CHECK(id=1), published INTEGER NOT NULL);
CREATE TABLE game_cash_log (id INTEGER PRIMARY KEY, round INTEGER NOT NULL, player TEXT NOT NULL, delta REAL NOT NULL, balance REAL NOT NULL, reason TEXT NOT NULL);
CREATE INDEX game_cash_log_player ON game_cash_log(player,round);
CREATE INDEX game_appeal_match ON game_appeal(match_id,id);
CREATE TABLE game_cash_context (id INTEGER PRIMARY KEY CHECK(id=1), round INTEGER NOT NULL, reason TEXT NOT NULL);
CREATE TRIGGER game_cash_audit AFTER UPDATE OF cash ON game_player
WHEN NEW.cash<>OLD.cash AND EXISTS(SELECT 1 FROM game_cash_context WHERE id=1)
BEGIN
  INSERT INTO game_cash_log(round,player,delta,balance,reason) SELECT round,NEW.token,ROUND(NEW.cash-OLD.cash,2),ROUND(NEW.cash,2),reason FROM game_cash_context WHERE id=1;
END;

CREATE TABLE game_heart_paid (id INTEGER PRIMARY KEY CHECK(id=1));
CREATE TABLE game_cell_result (round INTEGER NOT NULL, cell TEXT NOT NULL, team_id TEXT, representative INTEGER, PRIMARY KEY(round,cell));
