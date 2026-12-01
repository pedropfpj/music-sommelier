// Local-only provider fixture. This module is never imported by a production API.
export const previewTrack = { artist: 'Sonic Lab', title: 'Sinal de teste (Live)', style: 'house', catalogId: 'sonic-lab-live-v1' };
const rate=8000,count=rate*8,audio=Buffer.alloc(44+count*2);
audio.write('RIFF');audio.writeUInt32LE(audio.length-8,4);audio.write('WAVEfmt ',8);audio.writeUInt32LE(16,16);audio.writeUInt16LE(1,20);audio.writeUInt16LE(1,22);audio.writeUInt32LE(rate,24);audio.writeUInt32LE(rate*2,28);audio.writeUInt16LE(2,32);audio.writeUInt16LE(16,34);audio.write('data',36);audio.writeUInt32LE(count*2,40);
for(let n=0;n<count;n++)audio.writeInt16LE(Math.round(Math.sin(n*Math.PI*2*220/rate)*500),44+n*2);
export function serveMessagePreview(req,res,url,body,origin) {
  if(url.pathname==='/__lab-tone.wav') {res.writeHead(200,{'Content-Type':'audio/wav','Cache-Control':'no-store'});res.end(audio);return true;}
  if(url.pathname==='/api/track-metadata') {
    const exact=body.artist===previewTrack.artist && body.song===previewTrack.title;
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({best:exact?{artist:previewTrack.artist,song:previewTrack.title,previewUrl:origin+'/__lab-tone.wav'}:null}));return true;
  }
  return false;
}
export const previewCsp = "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src 'self'; media-src 'self' blob: data:; frame-src 'none'; form-action 'self'; base-uri 'self'";
export function injectMessagePreview(content) {
  return content.toString().replace('<head>','<head><script>localStorage.setItem("sonic_search:privacy:analytics:v1","no");</script>').replace('</body>','<script defer src="/scripts/friend-messages-preview-client.js"></script></body>');
}
