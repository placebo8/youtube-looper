// Loop test harness: opens the app with a real (or fake) YouTube video, runs A-B loops at
// several speeds and logs every loop jump, missed loop (played past B) and unexpected stop.
//   node run.mjs --video VIDEO_ID --a 30 --b 34 --rates 1,0.9,0.8,0.7,0.6 --loops 6
//   node run.mjs --fake            (offline, fake YouTube API; for the cloud sandbox)
//   --channel msedge|chrome (use an installed browser, no download)  --headed  --scenario fixed,change,ramp
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
let pw; try{ pw=require('playwright-core'); }catch(e){ pw=require('playwright'); }
const here=path.dirname(fileURLToPath(import.meta.url)), root=path.resolve(here,'../..');
const arg=(k,d)=>{ const i=process.argv.indexOf('--'+k); if(i<0) return d; const v=process.argv[i+1]; return (v==null||v.startsWith('--'))?true:v; };
const FAKE=!!arg('fake',false), VIDEO=arg('video','jNQXAC9IVRw'), A=+arg('a',5), B=+arg('b',9);
const RATES=String(arg('rates','1,0.9,0.8,0.75,0.7,0.65,0.6')).split(',').map(Number), LOOPS=+arg('loops',6);
const SCEN=String(arg('scenario','fixed,change,ramp')).split(','), CHANGE_S=+arg('change-seconds',60);
const OUT=arg('out',path.join(here,'results-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json'));
const fakeCfg=arg('fake-cfg','{}');

const srv=http.createServer((q,s)=>{ const u=decodeURIComponent(q.url.split('?')[0]); const f=path.join(root,u==='/'?'index.html':u);
  if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){ s.writeHead(404); s.end(); return; }
  const ext=path.extname(f); s.writeHead(200,{'content-type':{'.html':'text/html; charset=utf-8','.js':'text/javascript','.png':'image/png'}[ext]||'application/octet-stream'}); fs.createReadStream(f).pipe(s); });
await new Promise(r=>srv.listen(0,'127.0.0.1',r)); const port=srv.address().port;

const launch={headless:!arg('headed',false),args:['--autoplay-policy=no-user-gesture-required']}; const ch=arg('channel',null); if(ch) launch.channel=ch;
const browser=await pw.chromium.launch(launch);
const DEV=arg('device',null);   // e.g. "iPhone 15" (Chromium with iPhone screen/UA/touch)
const page=await (await browser.newContext(DEV?{...pw.devices[DEV],defaultBrowserType:undefined}:{viewport:{width:430,height:900}})).newPage();
const consoleLog=[]; page.on('console',m=>consoleLog.push(m.text())); page.on('pageerror',e=>consoleLog.push('PAGEERROR '+e.message));
if(FAKE){ await page.addInitScript(c=>{ window.FAKE_YT=JSON.parse(c); },fakeCfg);
  await page.route('https://www.youtube.com/iframe_api',r=>r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(here,'fake-yt.js'),'utf8')})); }
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const log=(...x)=>console.log(new Date().toISOString().slice(11,23),...x);

// --bpm N --bars N: BPM 마디 mode (B = A + bars x beats x 60/bpm) instead of A-B
const BPM=+arg('bpm',0), BARS=+arg('bars',1);
await page.goto(`http://127.0.0.1:${port}/index.html?v=${VIDEO}&a=${A}`+(BPM?`&m=bar&bpm=${BPM}&bars=${BARS}&bt=4`:`&b=${B}`)+'&debug=1');
const t0=Date.now(); while(!(await page.evaluate(()=>ytReady&&P.d()>0))){ if(Date.now()-t0>30000) throw new Error('YouTube player not ready after 30 s'); await sleep(200); }
await page.evaluate(()=>{ try{ yt.mute(); }catch(e){} if(lm==='bar'){ syncB(); setLoop(true); } });
const LOOP=await page.evaluate(()=>({A,B,lm})); log('loop',LOOP);
// sampler inside the page: reads the app's own state every 10 ms
await page.evaluate(()=>{
  const L=window.__lt={ev:[],jumps:0,prev:null,pass:{over:false},seek:null,frozenAt:null,lastT:null,tag:''};
  const push=e=>{ e.at=Math.round(performance.now()); e.tag=L.tag; L.ev.push(e); };
  const orig=P.seek; P.seek=s=>{ L.seekCall={at:performance.now(),from:P.t(),to:s,count}; push({k:'seek',from:+P.t().toFixed(3),to:s,count}); return orig.call(P,s); };
  setInterval(()=>{
    const t=P.t(), st=yt&&yt.getPlayerState?yt.getPlayerState():-9, now=performance.now(), rr=realRate();
    if(L.prev!=null&&t<L.prev-0.25){ L.jumps++; L.pass.over=false; L.seek={at:now,from:L.prev,to:t,rate:rr,count};
      push({k:'jump',from:+L.prev.toFixed(3),to:+t.toFixed(3),overB:+((L.prev-B)/rr*1000).toFixed(0),rate:rr,appRate:rate,count}); }
    if(L.seek&&st===1&&t>A+0.005&&t<B){ const lat=Math.round(now-(t-A)/rr*1000-L.seek.at); push({k:'resume',lat,rate:rr}); L.seek=null; }
    if(looping&&B!=null&&st===1&&t>B+0.4&&!L.pass.over&&!(L.seekCall&&now-L.seekCall.at<600)){ L.pass.over=true;
      push({k:'MISS',t:+t.toFixed(3),A,B,rate:rr,appRate:rate,count,jumpTimer:!!jumpTimer,pre,waiting,sinceLastJump:Math.round(now-lastJump),mp:+mediaPos().toFixed(3),anc:JSON.stringify(anc)}); }
    if(L.expect&&(st===2||st===0)&&!L.pausedFlag){ L.pausedFlag=true; push({k:'STOPPED',st,t:+t.toFixed(3),rate:rr,uiP}); }
    if(st!==2&&st!==0) L.pausedFlag=false;
    if(st===1&&t===L.lastT){ if(L.frozenAt==null) L.frozenAt=now; else if(now-L.frozenAt>1000&&!L.frozenFlag){ L.frozenFlag=true; push({k:'FROZEN',t,rate:rr}); } }
    else { L.frozenAt=null; L.frozenFlag=false; }
    L.lastT=t; L.prev=t;
  },10);
});
const st=()=>page.evaluate(()=>({jumps:__lt.jumps,rate,real:realRate(),st:yt.getPlayerState(),t:P.t(),count}));
const tag=t=>page.evaluate(t=>{ __lt.tag=t; },t);
const setRate=r=>page.evaluate(r=>setRate(r),r);
await page.click('#play'); await page.evaluate(()=>{ __lt.expect=true; });
{ const t1=Date.now(); while((await st()).st!==1){ if(Date.now()-t1>30000) throw new Error('video did not start (ad? blocked?)'); await sleep(200); } }
log('playing', await st());

async function waitLoops(n,r){ const s0=(await st()).jumps, lim=Date.now()+n*(LOOP.B-LOOP.A)/r*1000*1.6+4000;
  while(Date.now()<lim){ if((await st()).jumps-s0>=n) return true; await sleep(100); } return false; }

if(SCEN.includes('fixed')) for(const r of RATES){ await tag('fixed '+r); await setRate(r); await sleep(300); const ok=await waitLoops(LOOPS,r); log('fixed',r,ok?'ok':'TIMEOUT',await st()); }
if(SCEN.includes('change')){ await tag('change'); const end=Date.now()+CHANGE_S*1000;
  while(Date.now()<end){ const r=RATES[Math.floor(Math.random()*RATES.length)]; await setRate(r); await sleep(300+Math.random()*2500); }
  log('change done',await st()); }
if(SCEN.includes('ramp')){ await tag('ramp'); await setRate(Math.min(...RATES));
  await page.evaluate(()=>{ ramp=true; rampEvery=1; rampStep=0.05; rampTo=1; updRamp(); });
  const lim=Date.now()+120000; while(Date.now()<lim&&(await st()).rate<0.999) await sleep(200);
  await waitLoops(2,1); await page.evaluate(()=>{ ramp=false; updRamp(); }); log('ramp done',await st()); }

const ev=await page.evaluate(()=>__lt.ev);
const by={}; for(const e of ev){ const g=by[e.tag]||(by[e.tag]={jumps:0,seeks:0,miss:0,stopped:0,frozen:0,lat:[]}); if(e.k==='jump') g.jumps++; if(e.k==='seek') g.seeks++; if(e.k==='MISS') g.miss++; if(e.k==='STOPPED') g.stopped++; if(e.k==='FROZEN') g.frozen++; if(e.k==='resume') g.lat.push(e.lat); }
console.log('\nscenario        jumps seeks miss stop frozen  seek ms avg/max   (seeks > jumps = re-seek)');
for(const [k,g] of Object.entries(by)){ const avg=g.lat.length?Math.round(g.lat.reduce((a,b)=>a+b,0)/g.lat.length):'-'; console.log(k.padEnd(15),String(g.jumps).padStart(5),String(g.seeks).padStart(5),String(g.miss).padStart(4),String(g.stopped).padStart(4),String(g.frozen).padStart(6),'  '+avg+'/'+(g.lat.length?Math.max(...g.lat):'-')); }
for(const e of ev.filter(e=>/^[A-Z]/.test(e.k))) console.log('!!',JSON.stringify(e));
fs.writeFileSync(OUT,JSON.stringify({video:VIDEO,A,B,fake:FAKE,ua:await page.evaluate(()=>navigator.userAgent),events:ev,console:consoleLog.slice(-300)},null,1));
log('saved',OUT);
await browser.close(); srv.close();
