CREATE TABLE community_profiles (
  owner TEXT PRIMARY KEY, id TEXT NOT NULL UNIQUE, draft TEXT NOT NULL,
  public_data TEXT, updated_at TEXT NOT NULL
);
CREATE TABLE community_listings (
  owner TEXT NOT NULL, id TEXT PRIMARY KEY, draft TEXT NOT NULL,
  public_data TEXT, updated_at TEXT NOT NULL
);
CREATE INDEX community_listings_owner ON community_listings(owner, updated_at);
CREATE TABLE community_link_codes (
  owner TEXT PRIMARY KEY, code_hash TEXT NOT NULL UNIQUE, expires_at INTEGER NOT NULL
);
CREATE TABLE community_external_links (
  principal TEXT PRIMARY KEY, owner TEXT NOT NULL UNIQUE
);
