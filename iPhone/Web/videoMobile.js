;(() => {
  'use strict'
  const localized=globalThis.NekoLocale?.text??(value=>value)
  const uiText=globalThis.nekoTablet ? value=>localized(value).replaceAll('iPhone','iPad') : localized

  // The native player owns the clock, which persists across episode changes.
  function timer(player, panel, signal) {
    const bridge = globalThis.webkit?.messageHandlers?.neko
    if (!bridge || !globalThis.nekoSession || !globalThis.profileBook?.active) return
    const post = value => bridge.postMessage({
      action:'phoneSleep', value, session:globalThis.nekoSession, profileID:globalThis.profileBook.active
    })
    const group = document.createElement('details')
    group.className = 'np-phone-timer'
    const title = document.createElement('summary')
    const status = document.createElement('span')
    status.setAttribute('aria-live', 'polite')
    title.append(nekoIcon('clock', 20), uiText('Temporizador'), status, nekoIcon('right', 15))
    const choices = document.createElement('div')
    choices.className = 'np-choices'
    const options = new Map()
    for (const minutes of [15, 30, 45, 60, -1, 0]) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'np-choice'
      const label = document.createElement('span')
      label.textContent = minutes === 0 ? uiText('Desactivar') : minutes === -1 ? uiText('Al terminar') : minutes + ' min'
      button.setAttribute('aria-label', minutes === 0 ? uiText('Cancelar temporizador') : minutes === -1 ? uiText('Parar al terminar este vídeo') : uiText('Pausar en ') + minutes + uiText(' minutos'))
      button.append(label)
      button.addEventListener('click', () => {
        post(minutes)
        group.open = false
        title.focus({preventScroll:true})
      }, {signal})
      options.set(minutes, button)
      choices.append(button)
    }
    group.append(title, choices)
    panel.querySelector('.np-health').before(group)
    function refresh() {
      const available = ['loading', 'media'].includes(player.dataset.mode)
      group.hidden = !available && !group.hasAttribute('data-active')
      for (const [minutes, button] of options) button.disabled = !available && minutes !== 0
    }
    function paint({minutes, deadline}) {
      if (!options.has(minutes) || (minutes > 0 && !Number.isFinite(deadline))) return
      status.textContent = minutes === 0 ? uiText('Apagado') : minutes === -1 ? uiText('Al terminar') :
        (globalThis.NekoLocale?.english ? uiText('Pausa a las ') : uiText('Pausa ')) + new Date(deadline).toLocaleTimeString(globalThis.NekoLocale?.english?'en-US':'es', {hour:'2-digit', minute:'2-digit'})
      group.toggleAttribute('data-active', minutes !== 0)
      refresh()
      for (const [value, button] of options) button.setAttribute('aria-pressed', String(value === minutes))
    }
    paint({minutes:0})
    window.addEventListener('nekoSleep', event => paint(event.detail), {signal})
    group.addEventListener('toggle', () => { if (group.open) post('state') }, {signal})
    post('state')
    return refresh
  }

  // Reuse the same playback actions, including their focus and permission
  // checks. Keep the settings entries available in compact player layouts.
  function attachQuickActions(player) {
    const bar = player.querySelector('.np-top')
    const actions = document.createElement('div')
    actions.className = 'np-mobile-links'
    for (const [selector, label] of [['.np-outside-duo', 'Ver juntos'], ['.np-save', 'Descargar']]) {
      const entry = bar.querySelector(selector)
      if (!entry || entry.hidden) continue
      const caption = document.createElement('span')
      caption.textContent = uiText(label)
      entry.append(caption)
      entry.removeAttribute('aria-keyshortcuts')
      actions.append(entry)
    }
    if (actions.childElementCount) bar.querySelector('.np-details').before(actions)
  }

  // Each mount gets its own AbortSignal, even when reusing the video.
  function attach(player, getMedia, showUI, signal, notice) {
    const button = player.querySelector('.np-mini')
    const pip = 'picture-in-picture'
    const panel = player.querySelector('.np-panel')
    const refreshTimer = timer(player, panel, signal)
    attachQuickActions(player)
    const together = player.querySelector('.np-controls .np-duo')
    if (together && !together.hidden) {
      const shortcuts = document.createElement('div')
      shortcuts.className = 'np-mobile-actions'
      together.title = uiText('Ver juntos')
      together.setAttribute('aria-label', together.title)
      together.removeAttribute('aria-keyshortcuts')
      together.append(document.createTextNode(together.title))
      together.addEventListener('click', () => panel.querySelector('.np-close').click(), {capture:true, signal})
      shortcuts.append(together)
      const download = panel.querySelector('.np-download')
      if (download) {
        download.querySelector('span').textContent = player.querySelector('video.np-episode') ? uiText('Descargas') : uiText('Descargar')
        shortcuts.append(download)
      }
      panel.querySelector('.np-panel-head').after(shortcuts)
    }
    const tools = document.createElement('div')
    tools.className = 'np-mobile-tools'
    const controls = document.createElement('div')
    controls.className = 'np-mobile-playback'
    controls.append(panel.querySelector('.np-health'), panel.querySelector('.np-options'))
    tools.append(...panel.querySelectorAll(':scope > :not(.np-panel-head)'))
    panel.append(tools, controls)
    const nativeOutput = player.querySelector('.np-outputs-more')
    if (nativeOutput) {
      nativeOutput.querySelector('strong').textContent = uiText('Salida del iPhone')
      nativeOutput.querySelector('small').textContent = uiText('Elegir un destino de audio o vídeo')
    }

    // A remote message adapter is distinct from an HTMLVideoElement.
    function presentation() {
      const video = getMedia()
      if (player.dataset.mode !== 'media' || !video?.isConnected ||
          video.disablePictureInPicture || video.webkitCurrentPlaybackTargetIsWireless) return
      try {
        if (video.webkitSupportsPresentationMode?.(pip) && video.webkitSetPresentationMode) {
          const active = video.webkitPresentationMode === pip
          return {active, change: () => video.webkitSetPresentationMode(active ? 'inline' : pip)}
        }
        const doc = video.ownerDocument
        if (doc?.pictureInPictureEnabled && video.requestPictureInPicture && video.videoWidth) {
          const active = doc.pictureInPictureElement === video
          return {active, change: () => active ? doc.exitPictureInPicture() : video.requestPictureInPicture()}
        }
      } catch {}
    }

    let watched, events
    function refresh() {
      refreshTimer?.()
      const media = getMedia()
      if (media !== watched) {
        events?.abort()
        watched = media
        if (media?.ownerDocument) {
          events = new AbortController()
          for (const type of ['loadedmetadata', 'resize', 'webkitpresentationmodechanged',
            'enterpictureinpicture', 'leavepictureinpicture', 'webkitcurrentplaybacktargetiswirelesschanged']) {
            media.addEventListener(type, refresh, {signal:events.signal})
          }
        }
      }
      const state = presentation()
      button.toggleAttribute('data-pip', !!state)
      button.setAttribute('aria-pressed', String(!!state?.active))
      button.title = state?.active ? uiText('Volver al reproductor') : uiText('Imagen dentro de imagen')
      button.setAttribute('aria-label', button.title)
      button.removeAttribute('aria-keyshortcuts')
    }

    async function togglePiP() {
      const state = presentation()
      if (!state) {
        notice?.(uiText('Este vídeo no admite imagen dentro de imagen.'))
        return
      }
      try {
        await state.change()
      } catch {
        if (!signal.aborted) notice?.(uiText('No se pudo cambiar a la ventana flotante.'))
      }
      if (!signal.aborted) refresh()
    }
    button.addEventListener('click', event => {
      event.stopImmediatePropagation()
      togglePiP()
    }, {capture:true, signal})

    // Keep Neko’s controls when WebKit supports fullscreen elements.
    // Pass the user gesture directly to the API without going through Swift.
    const syncFull = () => window.dispatchEvent(new Event('neko-full'))
    let changing = false
    async function toggleFull() {
      if (changing) return
      changing = true
      try {
        if (document.fullscreenElement) {
          await document.exitFullscreen()
          return
        }
        if (document.fullscreenEnabled && player.requestFullscreen) {
          try {
            await player.requestFullscreen()
            return
          } catch {
            if (signal.aborted) return
          }
        }
        const video = getMedia()
        if (video?.webkitDisplayingFullscreen) video.webkitExitFullscreen()
        else if (video?.webkitEnterFullscreen && video.webkitSupportsFullscreen !== false) video.webkitEnterFullscreen()
        else notice?.(uiText('Gira el iPhone para ver el vídeo en horizontal.'))
      } catch {
        if (!signal.aborted) notice?.(uiText('Gira el iPhone para ver el vídeo en horizontal.'))
      } finally {
        changing = false
        if (!signal.aborted) {
          syncFull()
          showUI()
        }
      }
    }
    document.addEventListener('fullscreenchange', syncFull, {signal})
    for (const full of player.querySelectorAll('.np-fullscreen,.np-outside-full')) {
      full.addEventListener('click', event => {
        event.stopImmediatePropagation()
        toggleFull()
      }, {capture:true, signal})
    }
    window.addEventListener('nekoPhone', ({detail}) => {
      if (detail === 'phonePiP') togglePiP()
      if (detail === 'phoneFull') toggleFull()
    }, {signal})

    function cleanLabel(node) {
      const label = node.getAttribute('aria-label')
      const short = label?.replace(/\s+\((?:⌘⇧)?(?:[A-Z]|espacio|space|esc)\)$/i, '')
      if (short && label !== short) node.setAttribute('aria-label', short)
    }
    for (const node of player.querySelectorAll('button[aria-label]')) cleanLabel(node)
    const changes = new MutationObserver(records => {
      for (const record of records) {
        if (record.attributeName === 'data-mode') refresh()
        else if (record.target.tagName === 'BUTTON') cleanLabel(record.target)
      }
    })
    changes.observe(player, {attributes:true, attributeFilter:['data-mode','aria-label'], subtree:true})
    signal.addEventListener('abort', () => {
      changes.disconnect()
      events?.abort()
      if (document.fullscreenElement === player) document.exitFullscreen().catch(() => {})
    }, {once:true})
    refresh()

    // One tap restores controls without pausing. Double-tap either side to skip ten seconds.
    let lastTap = 0, lastSide, hidden
    player.addEventListener('pointerdown', () => {
      hidden = player.classList.contains('np-idle')
    }, {capture:true, signal})
    player.addEventListener('click', event => {
      if (!event.target.matches('.np-player,.np-shade,.np-center') ||
          player.dataset.mode !== 'media' || player.classList.contains('np-adjusting')) {
        lastTap = 0
        return
      }
      const rect = player.getBoundingClientRect()
      const x = (event.clientX - rect.left) / rect.width
      const side = x < .35 ? 'rewind' : x > .65 ? 'forward' : ''
      const paused = player.classList.contains('np-paused')
      // While paused, a center tap still resumes playback. After the first
      // side tap, wait for a second without resuming playback or hiding controls.
      if (paused && !side) {
        lastTap = 0
        return
      }
      event.stopImmediatePropagation()
      const now = performance.now()
      if (side && side === lastSide && lastTap && now - lastTap < 340) {
        window.dispatchEvent(new CustomEvent('neko-transport', {detail:side}))
        lastTap = 0
        showUI()
      } else {
        lastSide = side
        lastTap = now
        if (paused || hidden || player.classList.contains('np-idle')) showUI()
        else player.classList.add('np-idle')
      }
    }, {capture:true, signal})
  }
  globalThis.NekoPhoneVideo = {attach}
})()
