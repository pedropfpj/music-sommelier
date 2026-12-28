// Local programming. Time bands are hints, never cut a video or promise a start time.
const SonicTvProgram = (() => {
  "use strict";
  const days = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
  const periods = ["Madrugada", "Manhã", "Fim da manhã", "Almoço", "Tarde", "Noite"];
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
  function slot(date) {
    const day = (date.getDay()+6)%7;
    const period = [6,10,12,14,18,24].findIndex(end => date.getHours()<end);
    const theme = week[day][period];
    const group = light.includes(theme) ? light : club.includes(theme) ? club :
      theme==="hip_hop" ? ["hip_hop","downtempo","house"] : ["psytrance","psycore","techno"];
    return {day,period,theme,group,key:[date.toDateString(),period].join("/")};
  }
  function recent(log, date, wholeWeek) {
    const start = new Date(date);
    start.setHours(0,0,0,0);
    if (wholeWeek) start.setDate(start.getDate() - (date.getDay()+6)%7);
    return [...log].filter(([,ms]) => ms >= +start && ms <= +date).sort((a,b)=>b[1]-a[1]);
  }
  function create(sets, random = Math.random) {
    const byId = new Map(sets.map(set=>[set.id,set]));
    const log = new Map(), failed = new Set(), skipped = new Set();
    let queue = [], key = "", last = "", expanded = false, outside = 0;
    function merge(rows) {
      if (!Array.isArray(rows)) return;
      for (const entry of rows) {
        if (!Array.isArray(entry)) continue;
        const [id,ms] = entry;
        if (byId.has(id) && Number.isFinite(ms) && ms>0) {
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
      const candidates = sets.filter(x=>fresh(x.id) && !used.has(x.id));
      const pool = band.period===3 && !expanded ? candidates.filter(x=>light.includes(x.theme)) : candidates;
      outside = candidates.length - pool.length;
      while (queue.length < 3 && pool.length) {
        const prev = queue.at(-1)?.theme || last;
        let best = -1, at = 0;
        for (let i=0;i<pool.length;i++) {
          const {theme} = pool[i];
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
    return {plan,advance,byId,log,merge,failed,skipped,
      get outside(){return outside;}, expand(){expanded=true;} };
  }
  return {days,periods,themes,week,slot,recent,create};
})();
if (typeof module==="object") module.exports=SonicTvProgram;
