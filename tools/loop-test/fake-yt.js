// Fake YouTube IFrame API for offline runs (cloud sandbox can't reach youtube.com).
// Mimics what matters for the loop engine: media clock at playbackRate, seek latency with
// state 3 (buffering), coarse getCurrentTime updates. Knobs via window.FAKE_YT = {...}.
(()=>{
  const cfg=Object.assign({seekMin:120,seekMax:300,tick:0,dur:240,rateDelay:50,stale:false,noBuffer:false},window.FAKE_YT||{});
  const S={UNSTARTED:-1,ENDED:0,PLAYING:1,PAUSED:2,BUFFERING:3,CUED:5};
  class Player{
    constructor(el,o){
      const box=typeof el==='string'?document.getElementById(el):el;
      box.innerHTML='<div style="color:#fff;padding:20px;font:14px monospace">FAKE YT '+o.videoId+'</div>';
      this.o=o; this.ev=o.events||{}; this.st=S.CUED; this.pos=(o.playerVars&&o.playerVars.start)||0;
      this.wall=performance.now(); this.r=1; this.vol=100; this.muted=false; this.seekT=null;
      setTimeout(()=>this.ev.onReady&&this.ev.onReady({target:this}),50);
    }
    _now(){ if(this.st===S.PLAYING||(cfg.stale&&this.seekT)){ const n=performance.now(); this.pos+=(n-this.wall)/1000*this.r; this.wall=n; if(this.pos>=cfg.dur){ this.pos=cfg.dur; this._set(S.ENDED); } } return this.pos; }
    _set(s){ if(this.st===s) return; this._now(); this.st=s; this.wall=performance.now(); this.ev.onStateChange&&this.ev.onStateChange({data:s,target:this}); }
    getCurrentTime(){ const p=this._now(); return cfg.tick?Math.floor(p*1000/cfg.tick)*cfg.tick/1000:p; }
    getDuration(){ return cfg.dur; }
    getPlayerState(){ return this.st; }
    playVideo(){ if(this.seekT) return; this._set(S.PLAYING); }
    pauseVideo(){ if(this.seekT){ clearTimeout(this.seekT); this.seekT=null; } this._set(S.PAUSED); }
    // stale: getCurrentTime keeps reporting the old (moving) position until the seek lands
    // noBuffer: state stays 1 (PLAYING) while seeking, as YouTube does for buffered seeks
    seekTo(s){ const was=this.st===S.PLAYING||!!this.seekT; this._now();
      if(!was){ this.pos=s; this.wall=performance.now(); return; } if(this.seekT) clearTimeout(this.seekT);
      const lat=cfg.seekMin+Math.random()*(cfg.seekMax-cfg.seekMin);
      if(!cfg.stale){ this.pos=s; this.wall=performance.now(); }
      if(!cfg.noBuffer) this._set(S.BUFFERING);
      this.seekT=setTimeout(()=>{ this.seekT=null; this._now(); this.pos=s; this.wall=performance.now(); if(this.st!==S.PLAYING) this._set(S.PLAYING); },lat); }
    setPlaybackRate(r){ setTimeout(()=>{ this._now(); this.r=r; },cfg.rateDelay); }
    getPlaybackRate(){ return this.r; }
    getAvailablePlaybackRates(){ return [0.25,0.5,0.75,1,1.25,1.5,1.75,2]; }
    setVolume(v){ this.vol=v; } mute(){ this.muted=true; } unMute(){ this.muted=false; } isMuted(){ return this.muted; }
  }
  window.YT={Player,PlayerState:S};
  setTimeout(()=>window.onYouTubeIframeAPIReady&&window.onYouTubeIframeAPIReady(),0);
})();
