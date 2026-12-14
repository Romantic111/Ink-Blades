CREATE TABLE profile_showcase(user_id TEXT PRIMARY KEY REFERENCES platform_user(id), theme TEXT NOT NULL, tags TEXT NOT NULL,
  motto TEXT NOT NULL, pinned INTEGER, medals TEXT NOT NULL, memory TEXT NOT NULL);
CREATE TABLE contest_audit(id INTEGER PRIMARY KEY, actor TEXT NOT NULL, event TEXT NOT NULL, round INTEGER, detail TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE report_config(id INTEGER PRIMARY KEY CHECK(id=1), enabled_since INTEGER NOT NULL);
CREATE TABLE report_attempt(round INTEGER PRIMARY KEY REFERENCES settlement_history(round) ON DELETE CASCADE);
CREATE TABLE settlement_history(round INTEGER PRIMARY KEY, before_state TEXT NOT NULL, after_state TEXT NOT NULL, report TEXT, created INTEGER NOT NULL);
CREATE TABLE contest_reminder(round INTEGER PRIMARY KEY, sent INTEGER NOT NULL);
CREATE TABLE custom_event(id INTEGER PRIMARY KEY, title TEXT NOT NULL, rules TEXT NOT NULL, deadline INTEGER NOT NULL, max_score INTEGER NOT NULL, published INTEGER NOT NULL DEFAULT 0);
CREATE TABLE custom_entry(id INTEGER PRIMARY KEY, event INTEGER NOT NULL REFERENCES custom_event(id), author TEXT NOT NULL REFERENCES platform_user(id), body TEXT NOT NULL, UNIQUE(event,author));
CREATE TABLE custom_grade(entry INTEGER NOT NULL REFERENCES custom_entry(id), judge TEXT NOT NULL REFERENCES platform_user(id), points REAL NOT NULL, comment TEXT NOT NULL, PRIMARY KEY(entry,judge));
