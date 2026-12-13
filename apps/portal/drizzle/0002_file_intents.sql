CREATE TABLE people_file_intents (
 storage_key TEXT PRIMARY KEY NOT NULL,
 request_id TEXT NOT NULL,
 document_id TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('pending','committed')),
 created_at TEXT NOT NULL
);
