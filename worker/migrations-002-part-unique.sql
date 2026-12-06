-- 2026-12-06: 같은 영상도 태그가 다르면 따로 등록 (UNIQUE(vid,owner) → UNIQUE(vid,owner,part))
-- SQLite는 UNIQUE를 바로 바꿀 수 없어 새 표를 만들어 옮겨요. id를 그대로 옮기니 신고 기록도 그대로예요. 이미 만든 DB에 한 번만 실행.
CREATE TABLE entries_new(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  vid TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  f REAL NOT NULL,
  bpm REAL NOT NULL,
  beats INTEGER NOT NULL,
  part TEXT NOT NULL DEFAULT 'BAND',
  owner TEXT NOT NULL,
  uses INTEGER NOT NULL DEFAULT 0,
  reports INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0,
  pinned INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL,
  UNIQUE(vid, owner, part)
);
INSERT INTO entries_new(id,vid,title,f,bpm,beats,part,owner,uses,reports,hidden,pinned,created,updated)
  SELECT id,vid,title,f,bpm,beats,part,owner,uses,reports,hidden,pinned,created,updated FROM entries;
DROP TABLE entries;
ALTER TABLE entries_new RENAME TO entries;
CREATE INDEX IF NOT EXISTS entries_vid ON entries(vid);
