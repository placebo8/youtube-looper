# 루프 테스트 하네스

앱(`index.html`)을 진짜 유튜브 영상(또는 가짜 유튜브)으로 열어 A-B 반복을 여러 배속으로 돌리고,
점프·놓친 반복(B를 지나 계속 재생)·예상 밖 멈춤을 기록해요.

```
cd tools/loop-test
npm install                     # playwright-core만 (브라우저는 설치된 Edge/Chrome 사용)
node run.mjs --channel msedge --video jNQXAC9IVRw --a 5 --b 9 --loops 6
node run.mjs --fake             # 유튜브 없이 (클라우드 등)
```

옵션: `--rates 1,0.9,0.8,0.7,0.6` `--scenario fixed,change,ramp` `--change-seconds 60` `--headed`
`--fake-cfg '{"tick":250,"stale":true,"noBuffer":true,"seekMin":220,"seekMax":450}'` (가짜 유튜브 특성: seek 지연, seek 중 옛 위치 보고, 버퍼링 상태 없음)
`--device "iPhone 15"` (아이폰 화면·UA 흉내) `--bpm 113 --bars 1` (BPM 마디 모드)

클라우드에서 진짜 유튜브를 쓰려면 환경 네트워크가 "전체"여야 해요(영상 서버 *.googlevideo.com). 클라우드 IP에서는 일부 영상이 오류 150으로 막혀서 `dQw4w9WgXcQ`처럼 열리는 영상을 써요.

결과: 표 요약 + `results-*.json` (모든 이벤트와 콘솔 로그).
- `seeks` 루프가 건 seek 수. `jumps`보다 많으면 같은 점프를 다시 건 것(재-seek 폭주)
- `MISS` 반복 중인데 B를 0.4초 넘게 지나 재생
- `STOPPED` 영상이 멈춤/끝남 · `FROZEN` 재생 상태인데 시간이 1초 넘게 그대로
