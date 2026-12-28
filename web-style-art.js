// The two editions are independent local files. Only known catalog IDs form URLs.
(function (root) {
  "use strict";
  const groups = Object.freeze({
    rock_wave: Object.freeze("rock alternative_rock indie_rock classic_rock hard_rock psychedelic_rock grunge shoegaze punk post_punk new_wave darkwave".split(" ")),
    psytrance: Object.freeze("psytrance forest_psy dark_psy twilight_psy dark_experimental psycore psybreaks psybient freeform full_on full_on_night full_on_morning psy_comercial progressive_psy slambient hi_tech dark_progressive goa_trance trance_uplifting tech_trance hard_trance progressive_trance acid_trance balearic_trance dream_trance vocal_trance".split(" ")),
    techno: Object.freeze("techno acid_techno hard_techno dub_techno hypnotic_techno raw_techno detroit_techno deep_techno ambient_techno bleep_techno tribal_techno hardgroove_techno broken_techno schranz ebm minimal_techno melodic_techno industrial_techno peak_time_techno gabber".split(" ")),
    edm: Object.freeze("edm progressive_edm big_room_house future_house slap_house tropical_house complextro electronic_dance_pop eurodance edm_trap melodic_dubstep brostep big_room_techno mainstage_techno".split(" ")),
    house: Object.freeze("house deep_house tech_house progressive_house afro_house organic_house bass_house electro_house minimal_deep_tech jackin_house soulful_house disco_house garage_house chicago_house french_house funky_house tribal_house latin_house piano_house melodic_house microhouse ghetto_house".split(" ")),
    drum_and_bass: Object.freeze("drum_and_bass liquid_dnb neurofunk jump_up jungle darkstep techstep hardstep atmospheric_jungle ragga_jungle sambass drumfunk big_beat breakbeat brazilian_funk uk_garage future_garage dubstep chillstep post_dubstep drumstep halftime_bass footwork_juke trap future_bass riddim experimental_bass wave hardwave breakcore nu_skool_breaks florida_breaks bassline uk_bass wonky glitch_hop neurohop jersey_club baltimore_club ballroom_vogue_beats kuduro_eletronico batida singeli shangaan_electro ghettotech".split(" ")),
    hardstyle: Object.freeze("hardstyle hardcore frenchcore speedcore rawstyle crossbreed euphoric_hardstyle reverse_bass hard_dance uk_hardcore terrorcore extratone makina".split(" ")),
    downtempo: Object.freeze("downtempo ambient chillout trip_hop coldwave synthwave witch_house idm electro dark_ambient space_ambient ambient_house ambient_dub lowercase microsound electroacoustic musique_concrete berlin_school kosmische_musik italo_disco hi_nrg retrowave outrun darksynth minimal_wave futurepop industrial_dance deconstructed_club".split(" ")),
    hip_hop_rap: Object.freeze("hip_hop rap_brasileiro trap_brasileiro trap_rap west_coast_hip_hop lofi_beats alternative_hip_hop".split(" ")),
    reggae_dub: Object.freeze("reggae roots_reggae dub dancehall ska".split(" ")),
    pop_soul: Object.freeze("pop rnb soul funk_soul kpop indie_pop neo_soul".split(" ")),
    jazz_blues: Object.freeze("jazz blues bebop electric_blues soul_jazz jazz_vocal".split(" ")),
    brazilian: Object.freeze("indie_brasileiro rock_brasileiro mpb samba bossa_nova forro sertanejo pagode".split(" ")),
    latin_caribbean: Object.freeze("reggaeton bachata cumbia salsa".split(" ")),
    folk_country_traditional: Object.freeze("indie_folk folk country folk_rock".split(" ")),
    african_global: Object.freeze("amapiano afrobeats".split(" ")),
    metal: Object.freeze("metal black_metal death_metal thrash_metal pop_punk".split(" ")),
    classical: Object.freeze("classical".split(" "))
  });
  const known = new Set(Object.values(groups).flat());
  const imageURL = (edition, id) => "web-style-art/v1/" + edition + "/" + id + ".webp";

  // Generated with node scripts/build-web-style-thumbnails.mjs. Keep a
  // separate ID map so reordering families cannot shift any artwork.
  const thumbnails = {"url":"web-style-art/v1/ink-thumbnails-0a1051d384f2.webp","columns":18,"stride":48,"gutter":2,"scale":2,"ids":"acid_techno acid_trance afro_house afrobeats alternative_hip_hop alternative_rock amapiano ambient ambient_dub ambient_house ambient_techno atmospheric_jungle bachata balearic_trance ballroom_vogue_beats baltimore_club bass_house bassline batida bebop berlin_school big_beat big_room_house big_room_techno black_metal bleep_techno blues bossa_nova brazilian_funk breakbeat breakcore broken_techno brostep chicago_house chillout chillstep classic_rock classical coldwave complextro country crossbreed cumbia dancehall dark_ambient dark_experimental dark_progressive dark_psy darkstep darksynth darkwave death_metal deconstructed_club deep_house deep_techno detroit_techno disco_house downtempo dream_trance drum_and_bass drumfunk drumstep dub dub_techno dubstep ebm edm edm_trap electric_blues electro electro_house electroacoustic electronic_dance_pop euphoric_hardstyle eurodance experimental_bass extratone florida_breaks folk folk_rock footwork_juke forest_psy forro freeform french_house frenchcore full_on full_on_morning full_on_night funk_soul funky_house future_bass future_garage future_house futurepop gabber garage_house ghetto_house ghettotech glitch_hop goa_trance grunge halftime_bass hard_dance hard_rock hard_techno hard_trance hardcore hardgroove_techno hardstep hardstyle hardwave hi_nrg hi_tech hip_hop house hypnotic_techno idm indie_brasileiro indie_folk indie_pop indie_rock industrial_dance industrial_techno italo_disco jackin_house jazz jazz_vocal jersey_club jump_up jungle kosmische_musik kpop kuduro_eletronico latin_house liquid_dnb lofi_beats lowercase mainstage_techno makina melodic_dubstep melodic_house melodic_techno metal microhouse microsound minimal_deep_tech minimal_techno minimal_wave mpb musique_concrete neo_soul neurofunk neurohop new_wave nu_skool_breaks organic_house outrun pagode peak_time_techno piano_house pop pop_punk post_dubstep post_punk progressive_edm progressive_house progressive_psy progressive_trance psy_comercial psybient psybreaks psychedelic_rock psycore psytrance punk ragga_jungle rap_brasileiro raw_techno rawstyle reggae reggaeton retrowave reverse_bass riddim rnb rock rock_brasileiro roots_reggae salsa samba sambass schranz sertanejo shangaan_electro shoegaze singeli ska slambient slap_house soul soul_jazz soulful_house space_ambient speedcore synthwave tech_house tech_trance techno techstep terrorcore thrash_metal trance_uplifting trap trap_brasileiro trap_rap tribal_house tribal_techno trip_hop tropical_house twilight_psy uk_bass uk_garage uk_hardcore vocal_trance wave west_coast_hip_hop witch_house wonky"};
  const slots = new Map(thumbnails.ids.split(" ").map((id, index) => [id, index]));
  let atlasFailed = false;
  const initiallyExpanded = root.matchMedia?.("(min-width: 761px)")?.matches;

  // Change the scene on each family's cover daily without changing the filter.
  function featured(id, today) {
    const styles = Object.prototype.hasOwnProperty.call(groups, id) && groups[id];
    if (!styles) return "";
    const day = Math.floor(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) / 86400000);
    return styles[day % styles.length];
  }

  function attach(host, id, isGroup = false) {
    if (!host) return;
    const today = isGroup || host.id === "dailySubgenre" ? new Date() : null;
    const style = isGroup ? featured(id, today) : id;
    const previous = host.firstElementChild;
    const current = previous?.classList.contains("sonic-style-photo") ? previous : null;
    if (!known.has(style)) {
      current?.remove();
      return;
    }

    // Illustrated sleeves in the style list. Photography in the search results
    // and on featured tiles. Keep the day's pick distinct from the adjacent tiles.
    const illustrated = host.id === "topSwipeFallback" || !!host.dataset.style ||
      (host.id === "dailySubgenre" && Object.keys(groups).some(key => featured(key, today) === style));
    const src = imageURL(illustrated ? "ink" : "photo", style);
    if (current?.dataset.art === src) return current;
    const img = host.ownerDocument.createElement("img");
    img.className = "sonic-style-photo";
    img.dataset.art = src;
    img.alt = "";
    img.draggable = false;
    img.loading = host.dataset.quickGenre || host.id === "dailySubgenre" ? "eager" : "lazy";
    img.decoding = "async";
    img.fetchPriority = host.id === "dailySubgenre" ? "auto" : "low";
    const slot = host.dataset.webPickerStyle === style && !atlasFailed && "srcset" in img
      ? slots.get(style) : undefined;
    img.addEventListener("error", () => {
      // Do not replace an official cover or re-insert a detached image.
      if (!img.parentNode) return;
      if (img.hasAttribute("srcset")) {
        atlasFailed = true;
        img.loading = "lazy";
        img.removeAttribute("srcset");
        img.style.removeProperty("object-position");
        img.src = src;
      } else if (img.getAttribute("src") === src) {
        img.src = imageURL(illustrated ? "photo" : "ink", style);
      } else {
        img.hidden = true;
      }
    });
    current?.remove();
    host.prepend(img);
    if (slot === undefined) {
      img.src = src;
    } else {
      // A single density candidate gives the same CSS crop at every DPR.
      // No src here: a 1x candidate would load full-size art on desktops.
      if (initiallyExpanded) img.loading = "eager";
      const { columns, stride, gutter, url, scale } = thumbnails;
      const x = slot % columns * stride + gutter;
      const y = Math.floor(slot / columns) * stride + gutter;
      img.style.objectPosition = `-${x}px -${y}px`;
      img.srcset = `${url} ${scale}x`;
    }
    return img;
  }

  root.SonicStyleArt = Object.freeze({ groups, attach });
})(window);
