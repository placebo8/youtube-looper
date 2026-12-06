-- LOOP 공용 라이브러리 (Cloudflare D1). 여러 번 실행해도 안전.
CREATE TABLE IF NOT EXISTS entries(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  vid TEXT NOT NULL,             -- YouTube 영상 ID (11자)
  title TEXT NOT NULL DEFAULT '',
  f REAL NOT NULL,               -- 1마디 첫 박 (초)
  bpm REAL NOT NULL,
  beats INTEGER NOT NULL,
  part TEXT NOT NULL DEFAULT 'BAND',   -- 세션: G1 G2 DR BA KEY BAND
  owner TEXT NOT NULL,           -- 기기 키의 SHA-256 (원래 키는 저장 안 함)
  uses INTEGER NOT NULL DEFAULT 0,
  reports INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0,
  pinned INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL,
  UNIQUE(vid, owner, part)       -- 한 사람은 영상·태그마다 버전 하나 (같은 태그로 다시 올리면 고쳐짐)
);
CREATE INDEX IF NOT EXISTS entries_vid ON entries(vid);
CREATE TABLE IF NOT EXISTS reports(entry_id INTEGER NOT NULL, owner TEXT NOT NULL, PRIMARY KEY(entry_id, owner));
CREATE TABLE IF NOT EXISTS quota(k TEXT NOT NULL, day TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY(k, day));
