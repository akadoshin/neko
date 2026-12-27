globalThis.checkProfile=async function(){
  const format=value=>'.ns-format[data-format="'+value+'"]'
  const mode=key=>'.ns-mode[data-mode="'+key+'"]'
  const chip='.ns-chip[data-genre="Drama"]'
  const snapshot=()=>[stored().genres,stored().avoidGenres,stored().preferredFormat]
  const initial=snapshot()
  const pressed=selector=>q(selector).getAttribute('aria-pressed')
  {
    const flags=[...document.querySelectorAll('.ns-flag')]
    const exit=q('.ns-dismiss').getBoundingClientRect()
    check('El cierre de perfil deja libres los interruptores al recorrer el panel',flags.length>0&&flags.every(b=>
      b.getBoundingClientRect().right<=exit.left&&document.getElementById(b.getAttribute('aria-describedby'))===b.querySelector('small')),true)
  }
  check('El panel muestra el formato actual y los dos grupos de géneros',
    [pressed(format('any')),pressed(mode('genres')),pressed(mode('avoidGenres'))],['true','true','false'])
  click(format('movie'))
  check('El cambio directo de formato actualiza el perfil y explica la prioridad',
    [stored().preferredFormat,pressed(format('movie')),q('.ns-overview p').textContent.includes('películas')],['movie','true',true])
  click('.ns-undo')
  check('Deshacer restaura el formato y devuelve el foco al control',
    [snapshot(),document.activeElement===q(format('movie'))],[initial,true])
  click(mode('avoidGenres'))
  click(chip)
  check('Evitar se guarda por separado de los favoritos',[...snapshot(),pressed(chip)],[[],['Drama'],'any','true'])
  click(mode('genres'))
  check('Alternar el grupo conserva el estado y avisa de un posible traslado',
    [pressed(chip),q(chip).getAttribute('aria-label').includes('Evitar'),stored().avoidGenres],['false',true,['Drama']])
  click(chip)
  check('Un género cambia de grupo sin quedar duplicado',snapshot(),[['Drama'],[],'any'])
  click('.ns-undo')
  check('Deshacer un traslado restaura ambos grupos',snapshot(),[[],['Drama'],'any'])
  click(mode('avoidGenres'))
  click(chip)
  click(mode('genres'))
  check('Los ajustes encajan en el panel y mantienen la selección inicial',
    [snapshot(),q('.ns-pane').scrollWidth<=q('.ns-pane').clientWidth+1],[initial,true])
  click('.ns-link[data-tab="chat"]')
  const draft='Quiero una serie para el fin de semana'
  const settled=async()=>{
    for(let n=0;n<40&&q('.ns-studio.thinking');n++)await wait()
    await wait()
  }
  check('Antes de enviar, Mika explica el uso de modelos en línea junto al campo',
    [q('.ns-input').getAttribute('aria-describedby'),q('.ns-disclosure small')?.textContent.includes('OpenAI o Anthropic')],
    ['ns-online-notice',true])
  q('.ns-input').value=draft
  click('.ns-disclosure button')
  check('El modo local conserva el borrador y no envía la consulta',
    [stored().assistantCloud,q('.ns-input').value,!!q('.ns-question'),!!q('.ns-disclosure')],[false,draft,false,false])
  click('.ns-link[data-tab="profile"]')
  check('Al desactivar la nube se oculta el cupo y no hay configuración de claves',
    [q('.ns-quota')?.hidden,!!q('.ns-connect-api')],[true,false])
  click('.ns-flag[data-key="assistantCloud"]')
  click('.ns-link[data-tab="chat"]')
  check('Reactivar el servicio muestra el aviso de privacidad antes del siguiente envío',
    [stored().assistantCloud,!!q('.ns-disclosure'),q('.ns-input').value],[true,true,draft])
  click('.ns-prompts button')
  click('.ns-link[data-tab="chat"]')
  check('Volver a pulsar Mika y escribir durante una respuesta conserva la consulta y el borrador',
    [!!q('.ns-studio.thinking'),q('.ns-input').value,press('.ns-input','Enter')],[true,draft,false])
  await settled()
  click('.ns-dismiss')
  nekoCommand('mika')
  check('Al reabrir, el borrador se mantiene en memoria y el historial recibe foco de teclado',
    [q('.ns-input').value,q('.ns-feed').tabIndex],[draft,0])
  for(let i=0;i<3;i++){
    q('.ns-input').value='Busca «serie»'
    q('.ns-form').requestSubmit()
    await settled()
  }
  const feed=q('.ns-feed')
  click('.ns-prompts button')
  feed.scrollTop=18
  await settled()
  check('Una nueva respuesta respeta la lectura del historial y permite volver al último mensaje',
    [Math.abs(feed.scrollTop-18)<2,q('.ns-latest').hidden],[true,false])
  click('.ns-latest')
  check('Volver al último mensaje lleva el foco al historial y deja visible el inicio de la respuesta',
    [q('.ns-latest').hidden,feed.scrollTop>18,document.activeElement===feed],[true,true,true])
  click('.ns-chat-head .ns-icon')
  click('.ns-confirm .ns-danger')
  click('.ns-link[data-tab="profile"]')
}
