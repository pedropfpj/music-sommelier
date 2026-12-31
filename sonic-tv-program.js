// Local programming. Time bands are hints, never cut a video or promise a start time.
const SonicTvProgram = (() => {
  "use strict";
  const days = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
  const periods = ["Madrugada", "Manhã", "Fim da manhã", "Almoço", "Tarde", "Noite"];
  const hours = [0,6,10,12,14,18,24];
  const themes = {
    ambient: "Ambient", organic_house: "Organic house", hip_hop: "Hip-hop & beats",
    downtempo: "Downtempo", chillout: "Chillout", deep_house: "Deep & tech house",
    house: "Club & house", techno: "Techno", psytrance: "Psytrance", psycore: "Psycore"
  };
  const week = [
    ["ambient","ambient","organic_house","chillout","hip_hop","deep_house"],
    ["downtempo","chillout","deep_house","ambient","hip_hop","house"],
    ["ambient","downtempo","organic_house","chillout","house","hip_hop"],
    ["deep_house","organic_house","house","downtempo","hip_hop","techno"],
    ["techno","chillout","deep_house","organic_house","house","psytrance"],
    ["psytrance","organic_house","house","chillout","hip_hop","techno"],
    ["deep_house","ambient","downtempo","chillout","organic_house","psycore"]
  ];
  const light = ["ambient","chillout","downtempo","organic_house"];
  const club = ["house","deep_house","techno"];
  // A nightly edition opens with the day's existing night style, then
  // crosses into two other styles. The guide and the queue share this data.
  const guests = [
    ["organic_house","ambient"],
    ["hip_hop","deep_house"],
    ["downtempo","chillout"],
    ["deep_house","house"],
    ["techno","psycore"],
    ["house","hip_hop"],
    ["psytrance","downtempo"]
  ];
  function windowFor(name,start,end,genres) {
    const clock = hour => String(hour%24).padStart(2,"0")+":00";
    return {name,start,end,genres,range:clock(start)+"–"+clock(end)};
  }
  // Count civil Mondays, not elapsed local hours (a DST week can be 167h).
  // Rotate the two palettes separately to keep every lunch in the light group.
  const other = ["techno","house","psytrance","hip_hop","psycore","deep_house"];
  let cachedWeek, guide;
  function guideFor(date) {
    const civil = Date.UTC(date.getFullYear(),date.getMonth(),date.getDate());
    const index = Math.floor((civil-Date.UTC(2026,11,28))/604800000);
    if (index===cachedWeek) return guide;
    const rotate = genre=>{
      const group = light.includes(genre) ? light : other;
      return group[(group.indexOf(genre)+index%group.length+group.length)%group.length];
    };
    guide = week.map((row,day)=>({
      bands:row.map((theme,i)=>windowFor(periods[i],hours[i],hours[i+1],[rotate(theme)])),
      show:windowFor("Sonic Search recomenda",20,22,[row.at(-1),...guests[day]].map(rotate))
    }));
    cachedWeek = index;
    return guide;
  }
  function slot(date) {
    const day = (date.getDay()+6)%7;
    const {bands,show} = guideFor(date)[day];
    const hour = date.getHours();
    const period = bands.findIndex(entry=>hour<entry.end);
    const featured = hour>=show.start && hour<show.end;
    const theme = bands[period].genres[0];
    const group = featured ? show.genres : light.includes(theme) ? light : club.includes(theme) ? club :
      theme==="hip_hop" ? ["hip_hop","downtempo","house"] : ["psytrance","psycore","techno"];
    // Distinguish both sides of the special even if a hidden tab misses 20:00.
    const phase = featured ? "show" : hour>=show.end ? "late" : "regular";
    return {day,period,theme,group,featured,entry:featured?show:bands[period],
      key:[date.toDateString(),period,phase].join("/")};
  }
  function recent(log, date, wholeWeek) {
    const start = new Date(date);
    start.setHours(0,0,0,0);
    if (wholeWeek) start.setDate(start.getDate() - (date.getDay()+6)%7);
    return [...log].filter(([,ms]) => ms >= +start && ms <= +date).sort((a,b)=>b[1]-a[1]);
  }
  function nextGenre(genres,prev,pool) {
    const start = genres.indexOf(prev)+1;
    for (let i=0;i<genres.length;i++) {
      const genre = genres[(start+i)%genres.length];
      if (pool.some(set=>set.theme===genre)) return genre;
    }
  }
  // Use the same source rules for the public gateway and the queue. The
  // channel ID is checked against the Atom entry before oEmbed confirmation.
  const sources = [
    ["UCV8pMjLasWLdoANBOICgahw", "Anjunachill", "ambient", /^(?:Anjunachill On Air \d+:\s*\S|Anjunachill The Yearbook \d{4} \(Continuous Mix\)$)|by Reflections \(1 Hour Mix\).*Ambient/i],
    ["UCha0QKR45iw7FCUQ3-1PnhQ", "Café del Mar", "chillout", /^Café del Mar Ibiza (?:Chillout Mix|Sunset Session)\b/i],
    ["UC1Tr6S-XLBk1NzNX1jErWMg", "Cafe De Anatolia", "organic_house", /\borganic (?:ethnic )?house\b.*\bDJ mix\b/i],
    ["UCnKq9RD9agkJ6Aztw9Sl_yg", "Cafe De Anatolia CHILL", "downtempo", /^Organic House & Downtempo Mix\b/i],
    ["UCbDgBFAketcO26wz-pR6OKA", "Anjunadeep", "deep_house", /^.+ \| (?:Live from Anjunakitchen|Anjunadeep Open Air)\b|^The Anjunadeep Edition \d+ with \S/i],
    ["UCjNpCOBtNDyk7kcs-wrX_dg", "Chris Luno", "deep_house", /\bdeep house mix\b/i],
    ["UCnOxaDXBiBXg9Nn9hKWu6aw", "Defected Records", "house", /^Live from Defected .+ \| .+ \| .*House Mix$/i],
    ["UC5SVvpt23PKpSkeDqh5CfZQ", "DJ FLY", "hip_hop", /^DJ Fly .+\(Full Vinyl Set\)$/i],
    ["UC8eXqFK48M3bBSmMO1FRgIA", "drumcodeofficial", "techno", /^.+ \[Drumcode Radio Live\/DCR\d+\]$/i],
    ["UCwEjmist8op3kPxKQHaJksQ", "909 Festival", "techno", /^.+ \|\| 909 FESTIVAL 20\d{2}$/i],
    ["UCU9CtsgMNo4PV44uEDHFfnQ", "MoDem Festival Official", "psytrance", /^.+ @ The Hive \| MoDem Festival 20\d{2}$/i]
  ];
  function words(text) {
    return text.normalize("NFKD").toLowerCase().replace(/[\p{M}\p{Cf}]/gu,"")
      .replace(/[^\p{L}\p{N}]+/gu," ").trim();
  }
  const nonSet = /\b(?:test(?:s|ing|e|es)?\d*|qa|demo(?:nstration)?|demonstracao|sample|fixture|placeholder|mock|sound ?check|camera check|rehearsal|ensaio|teaser|trailer|clips?|clipes?|highlights?|shorts?|snippets?|previews?|trechos?|excerpt|promo|advertisement|interview|entrevista|tutorial|how to|aftermovie|reupload|announcement|official (?:music )?video|music video|lyric video|behind the scenes|reaction|unboxing)\b/;
  // A bare 'IA' or 'AI' is not a disclosure. oEmbed does not identify
  // which part of a recording was generated, or supply the watch-page label.
  const generated = /\b(?:ai generated|(?:generated|created|made) (?:by|with|using) (?:ai|suno|udio)|(?:criad[oa]|gerad[oa]) (?:por|com) ia)\b/;
  const testDescription = /\b(?:test (?:video|stream|upload|broadcast)|for testing only|apenas (?:um )?teste|(?:video|transmissao) de teste|somente para testes)\b/;
  const broadcast = /\b(?:premiere|upcoming|estreia|live ?stream(?:ing)?|live now|ao vivo agora|24 7)\b/;
  function suitableTitle(title) {
    const value = words(title);
    return !!value && !nonSet.test(value) && !generated.test(value);
  }
  function eligibleFeed(row,description="") {
    // Descriptions can contain track names or calls for demos. Check specific
    // disclosures rather than applying the entire title filter to that text.
    const details = words(description);
    if (testDescription.test(details) || generated.test(details)) return false;
    return typeof row?.title==="string" && row.title.length<=180 && suitableTitle(row.title) &&
      !broadcast.test(words(row.title)) && sources.some(([,name,style,series])=>
        name===row.channel && style===row.theme && series.test(row.title));
  }
  function create(sets, random = Math.random) {
    const byId = new Map(), titles = new Set(), archived = new Map();
    const validId = id=>typeof id==="string" && /^[A-Za-z0-9_-]{11}$/.test(id);
    const normalize = title=>title.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
    const log = new Map(), failed = new Set(), skipped = new Set();
    let queue = [], key = "", last = "", expanded = false, outside = 0, left = 0;
    function insert(rows, fromFeed) {
      const size = byId.size;
      for (const row of rows) {
        if (!validId(row?.id) || byId.has(row.id) || !Object.hasOwn(themes,row.theme) ||
            typeof row.channel!=="string" || !row.channel.trim() || row.channel.length>160 ||
            typeof row.title!=="string" || !row.title.trim() || row.title.length>240) continue;
        if (fromFeed ? !eligibleFeed(row) : !suitableTitle(row.title)) continue;
        const title = normalize(row.title);
        if (!title || titles.has(title)) continue;
        titles.add(title);
        byId.set(row.id,row);
      }
      return byId.size-size;
    }
    // Static records have an independent editorial manifest checked at release.
    insert(sets,false);
    const add = rows=>insert(rows,true);
    const permanent = new Set(byId.keys());
    function merge(rows) {
      if (!Array.isArray(rows)) return;
      for (const entry of rows) {
        if (!Array.isArray(entry)) continue;
        const [id,ms,title,theme] = entry;
        // An upload can disappear from a rolling feed and be listed again later.
        // Keep its ID even when today's catalog has no matching metadata.
        if (validId(id) && Number.isFinite(ms) && ms>0 && ms<=8640000000000000) {
          if (!permanent.has(id)) {
            const info = byId.get(id) || {title,theme};
            if (typeof info.title==="string" && info.title.length<=240 && Object.hasOwn(themes,info.theme)) {
              archived.set(id,info);
              titles.add(normalize(info.title));
            }
          }
          skipped.delete(id);
          failed.delete(id);
          log.set(id,Math.min(log.get(id)??Infinity,ms));
        }
      }
    }
    function plan(date) {
      const band = slot(date);
      if (band.key !== key) { key = band.key; queue = []; expanded = false; }
      const fresh = id => !log.has(id) && !failed.has(id) && !skipped.has(id);
      queue = queue.filter(x=>fresh(x.id));
      const used = new Set(queue.map(x=>x.id));
      const candidates = [...byId.values()].filter(x=>fresh(x.id) && !used.has(x.id));
      const pool = band.period===3 && !expanded ? candidates.filter(x=>light.includes(x.theme)) : candidates;
      outside = candidates.length - pool.length;
      left = queue.length + pool.length;
      while (queue.length < 3 && pool.length) {
        const prev = queue.at(-1)?.theme || last;
        // Rotate the three featured genres in order, skipping exhausted
        // genres. Once the trio runs out, the normal pool is still available.
        const preferred = band.featured && nextGenre(band.group,prev,pool);
        let best = -1, at = 0;
        for (let i=0;i<pool.length;i++) {
          const {theme} = pool[i];
          if (preferred && theme!==preferred) continue;
          const score = (theme===band.theme ? 6 : band.group.includes(theme) ? 4 : 0)
            + (theme===prev && (queue.length || prev===band.theme) ? 0 : 3) + random();
          if (score>best) {best=score;at=i;}
        }
        queue.push(pool.splice(at,1)[0]);
      }
      return queue.slice();
    }
    function advance(id, reason, ms) {
      if (!byId.has(id)) return;
      last = byId.get(id).theme;
      queue = queue.filter(x=>x.id!==id);
      if (reason==="playing") merge([[id,ms]]);
      else if (reason==="error") failed.add(id);
      else skipped.add(id);
    }
    function history() {
      return [...log].map(([id,ms])=>{
        const info = archived.get(id);
        return info ? [id,ms,info.title,info.theme] : [id,ms];
      });
    }
    return {plan,advance,add,history,byId,log,merge,failed,skipped,
      lookup:id=>byId.get(id) || archived.get(id), get left(){return left;},
      get outside(){return outside;}, expand(){expanded=true;} };
  }
  return {days,periods,themes,week,guideFor,slot,recent,create,sources,suitableTitle,eligibleFeed};
})();
if (typeof module==="object") module.exports=SonicTvProgram;
