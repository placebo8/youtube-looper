-- 2026-12-05: 세션 칸 추가 (이미 만든 DB에 한 번만 실행)
ALTER TABLE entries ADD COLUMN part TEXT NOT NULL DEFAULT 'BAND';
