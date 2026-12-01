// Tools for the isolated local preview; production HTML never includes this file.
(function () {
  const box=document.createElement('aside');box.id='rockWavePreviewTools';
  box.style.cssText='position:relative;z-index:10000;margin:12px;padding:14px;border:1px solid #8de1ce;border-radius:10px;background:#09292d;color:#eafff8;font:15px/1.5 system-ui;';
  box.innerHTML='<strong>PRÉVIA · Rock, Punk Rock, New Wave e Dark Wave</strong><p>Áudios promocionais originais, sujeitos à disponibilidade do provedor. Contas locais de teste; nenhuma alteração na produção.</p><div style="display:flex;flex-wrap:wrap;gap:12px"><a href="/__lab" style="color:#96ffdc">Trocar conta de teste</a><a href="http://127.0.0.1:8802/__lab" style="color:#96ffdc" target="_blank" rel="noopener">Prévia social preservada</a><button type="button" id="rockWavePreviewFilters">Escolher estilo</button></div>';
  document.body.prepend(box);
  document.getElementById('rockWavePreviewFilters').onclick=()=>{
    if(typeof setActiveAppTab!=='function')return;
    if(document.querySelector('#tasteCalibrationScreen:not(.hidden)'))skipOrCancelInitialTasteCalibration();
    setActiveAppTab('filters',{focusPanel:true});document.getElementById('swipeStyleSearch')?.focus();
  };
})();
