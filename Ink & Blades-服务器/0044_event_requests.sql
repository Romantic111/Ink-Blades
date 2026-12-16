CREATE TABLE event_request(id INTEGER PRIMARY KEY, owner TEXT NOT NULL REFERENCES platform_user(id), spec TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'pending', reason TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, event INTEGER UNIQUE REFERENCES custom_event(id));
CREATE INDEX event_owner ON event_request(owner,state);
CREATE TABLE entry_design(entry INTEGER PRIMARY KEY REFERENCES custom_entry(id) ON DELETE CASCADE, design TEXT NOT NULL);
