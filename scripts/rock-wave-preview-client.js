// Tools for the isolated local preview; production HTML never includes this file.
(function () {
  const box=document.createElement('aside');box.id='rockWavePreviewTools';
  box.style.cssText='position:relative;z-index:10000;margin:12px;padding:14px;border:1px solid #8de1ce;border-radius:10px;background:#09292d;color:#eafff8;font:15px/1.5 system-ui;';
  box.innerHTML='<strong>PRÉVIA · Rock e subgêneros</strong><p>Trechos promocionais da Apple Music, sujeitos à disponibilidade do provedor. Use as contas locais de teste.</p><div style="display:flex;flex-wrap:wrap;gap:12px"><a href="/__lab" style="color:#96ffdc">Trocar conta de teste</a><a href="http://127.0.0.1:8802/__lab" style="color:#96ffdc" target="_blank" rel="noopener">Prévia social preservada</a><button type="button" id="rockWavePreviewFilters">Explorar Rock</button></div>';
  document.body.prepend(box);
  document.getElementById('rockWavePreviewFilters').onclick=()=>{
    if(typeof setActiveAppTab!=='function')return;
    if(document.querySelector('#tasteCalibrationScreen:not(.hidden)'))skipOrCancelInitialTasteCalibration();
    setActiveAppTab('filters', { focusPanel: true });
    const group = document.getElementById('swipeStyleGroup');
    const rock = Array.from(group?.options || []).find(option => option.label === 'Rock / Wave');
    if (rock) {
      group.value = rock.value;
      group.dispatchEvent(new Event('change', { bubbles: true }));
    }
    document.getElementById('swipeStyleSearch')?.focus();
  };
})();
