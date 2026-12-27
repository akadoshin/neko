'use strict'
// The film, chapters and walkthrough use one timeline. Copy is also the text alternative.
window.nekoMacSteps = [
  ['verify', 8, ['Verifica el archivo', 'Check the file'],
    ['Apple no ha notarizado Neko. Elige el DMG o ZIP en Descargas. Si no coincide con el publicado o no confías en el origen, no lo abras.',
     'Apple hasn’t notarized Neko. Select the DMG or ZIP in Downloads. If it doesn’t match the release or you don’t trust the source, don’t open it.']],
  ['install', 6, ['Abre el DMG', 'Open the DMG'],
    ['En Finder, abre Descargas y haz doble clic en el DMG de Neko. Si elegiste el ZIP, haz doble clic en él para descomprimirlo.',
     'In Finder, open Downloads and double-click the Neko DMG. If you chose the ZIP, double-click it to extract the app.']],
  ['move', 7, ['Arrastra Neko', 'Drag Neko'],
    ['En la ventana de Neko, arrastra la app a la carpeta Aplicaciones. Si usaste el ZIP, arrástrala desde Descargas a Aplicaciones en Finder.',
     'Drag the app to the Applications folder in the Neko window. For a ZIP, drag the app from Downloads to Applications in Finder.']],
  ['launch', 6, ['Abre la app', 'Open the app'],
    ['Cuando termine la copia, expulsa el disco Neko si usaste el DMG. En Aplicaciones, haz doble clic en Neko.',
     'Once the copy finishes, eject the Neko disk if you used the DMG. In Applications, double-click Neko.']],
  ['alert', 8, ['Pulsa «Listo»', 'Click Done'],
    ['Solo si el aviso dice que Apple no pudo verificar Neko. Si indica que la app está dañada o dañará tu Mac, no la abras.',
     'Only for the warning that Apple couldn’t verify Neko. If it says the app is damaged or will harm your Mac, don’t open it.']],
  ['settings', 5, ['Abre Configuración', 'Open Settings'],
    ['En la esquina superior izquierda de tu Mac, abre el menú Apple y elige Configuración del Sistema.',
     'Open the Apple menu in the top-left corner of your Mac and choose System Settings.']],
  ['privacy', 5, ['Busca el escudo', 'Find the shield'],
    ['En la barra lateral, haz clic en Privacidad y seguridad. Si no lo ves, desplázate hacia abajo.',
     'Click Privacy & Security in the sidebar. Scroll down if you don’t see it.']],
  ['allow', 8, ['Busca «Neko»', 'Find “Neko”'],
    ['Baja a Seguridad. Solo si verificaste el archivo y confías en el origen, pulsa «Abrir de todos modos» junto a Neko.',
     'Scroll down to Security. Only if you verified the file and trust the source, click Open Anyway beside Neko.']],
  ['confirm', 6, ['Confirma en tu Mac', 'Confirm on your Mac'],
    ['Comprueba que diga «Neko» y elige «Abrir». Si macOS te pide autenticarte, hazlo solo en tu Mac.',
     'Check that the name is “Neko” and click Open. If macOS asks you to authenticate, do so only on your Mac.']]
].map(([id,seconds,title,body])=>({id,seconds,title,body}))

// The movie covers both formats. For a known package, show only its Finder steps.
window.nekoMacInstructions = {
  dmg: {
    install: {body:['En Finder, abre Descargas y haz doble clic en el archivo .dmg. Se abrirá una ventana llamada Neko.',
      'In Finder, open Downloads and double-click the .dmg file. A window named Neko will open.']},
    move: {body:['En esa ventana, arrastra el icono de Neko a la carpeta Aplicaciones de la derecha. Espera a que termine la copia.',
      'In that window, drag the Neko icon to the Applications folder on the right. Wait for the copy to finish.']},
    launch: {body:['En la barra lateral de Finder, expulsa el disco Neko. Luego abre Aplicaciones y haz doble clic en Neko.',
      'Eject the Neko disk in the Finder sidebar. Then open Applications and double-click Neko.']}
  },
  zip: {
    verify: {body:['Apple no ha notarizado Neko. Elige el ZIP en Descargas. Si no coincide con el publicado o no confías en el origen, no lo abras.',
      'Apple hasn’t notarized Neko. Select the ZIP in Downloads. If it doesn’t match the release or you don’t trust the source, don’t open it.']},
    install: {title:['Descomprime el ZIP','Unzip the file'], body:['En Finder, abre Descargas y haz doble clic en el archivo .zip. Si ya ves la app Neko, sigue al próximo paso.',
      'In Finder, open Downloads and double-click the .zip file. If you already see the Neko app, go to the next step.']},
    move: {body:['Desde Descargas, arrastra la app Neko a Aplicaciones en la barra lateral de Finder.',
      'From Downloads, drag the Neko app to Applications in the Finder sidebar.']},
    launch: {body:['En Aplicaciones, haz doble clic en Neko. Si se abre sin avisos, ¡terminaste!',
      'In Applications, double-click Neko. If it opens without a warning, you’re done!']}
  }
}
