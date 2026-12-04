ALTER TABLE game_player ADD COLUMN down_round INTEGER;
ALTER TABLE game_player ADD COLUMN eliminated_round INTEGER;
CREATE TABLE game_knockdown (player TEXT NOT NULL, round INTEGER NOT NULL, attacker TEXT NOT NULL, rank INTEGER NOT NULL, PRIMARY KEY(player,round,attacker));
CREATE TABLE game_rescue (round INTEGER NOT NULL, rescuer TEXT NOT NULL, player TEXT NOT NULL, PRIMARY KEY(round,rescuer), UNIQUE(round,player));
CREATE TABLE game_recon (round INTEGER NOT NULL, player TEXT NOT NULL, intel TEXT NOT NULL, PRIMARY KEY(round,player));
CREATE TABLE game_bounty (match_id INTEGER NOT NULL, team_id TEXT NOT NULL, PRIMARY KEY(match_id,team_id));
CREATE TABLE game_combat (round INTEGER NOT NULL, player TEXT NOT NULL, eligible INTEGER NOT NULL, PRIMARY KEY(round,player));
