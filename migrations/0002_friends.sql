-- Friends and direct messages
CREATE TABLE IF NOT EXISTS friendships (
  id TEXT PRIMARY KEY,
  requester TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  addressee TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('pending', 'accepted')),
  created_at INTEGER NOT NULL,
  UNIQUE (requester, addressee)
);
CREATE INDEX IF NOT EXISTS friendships_addressee ON friendships(addressee);

CREATE TABLE IF NOT EXISTS dm_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  from_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS dm_pair ON dm_messages(from_id, to_id, id);
CREATE INDEX IF NOT EXISTS dm_to ON dm_messages(to_id, id);

CREATE TABLE IF NOT EXISTS dm_reads (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  friend_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_id INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, friend_id)
);
