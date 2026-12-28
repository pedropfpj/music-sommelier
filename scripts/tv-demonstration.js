// Served only by the local offline preview. No media playback or platform access.
(function () {
  if (!window.sonicOfflineLink || new URLSearchParams(location.search).get("tvDemo") !== "1") return;
  window.sonicOfflineLink.tvDemo = {
    Player: class {
      constructor(mount,options) {
        this.events=options.events;
        this.id=options.videoId;
        this.mount=mount;
        const bg=this.img=document.createElement('img');
        bg.alt='';
        bg.style.cssText='position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.7';
        const finish=document.createElement('button');
        finish.textContent="Simular fim do set  →";
        finish.type="button";
        finish.style.cssText='position:absolute;inset:auto 14px 14px auto;background:#121216;color:#fff';
        finish.onclick=()=>this.end();
        this.mount.append(bg,finish);
        queueMicrotask(()=>this.events.onReady({target:this}));
      }
      getVideoData(){return {video_id:this.id};}
      playVideo(){this.loadVideoById(this.id);}
      loadVideoById(id) {
        clearTimeout(this.timer);
        this.id=id;
        const set=sonicTvSets.find(s=>s.id===id);
        this.img.src="web-style-art/v1/photo/"+set.theme+".webp";
        queueMicrotask(()=>{if(id===this.id)this.events.onStateChange({target:this,data:1});});
        this.timer=setTimeout(()=>this.end(),10000);
      }
      end(){clearTimeout(this.timer);this.events.onStateChange({target:this,data:0});}
      setVolume(){} mute(){} unMute(){}
      destroy(){clearTimeout(this.timer);this.mount.remove();}
    }
  };
  window.addEventListener('DOMContentLoaded',()=>{
    const notice=document.createElement("p");
    notice.textContent="Simulação local sem áudio ou vídeo · troca a cada 10 s · histórico de teste separado";
    notice.style.cssText="font-size:13px;color:#ffc1b3;padding:0 0 12px";
    document.querySelector("#sonicTvPanel .tv-heading").after(notice);
    // The preview runs on a separate loopback origin without any account.
    if(typeof enterAppFromWelcome==="function") enterAppFromWelcome({initialTab:'tv',autoRecommendation:false});
  });
})();
