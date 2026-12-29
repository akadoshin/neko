;(() => {
  'use strict'

  const root = 'https://jkanime.net'
  const images = 'https://cdn.jkdesa.com/assets/images/animes/'
  const fields = ['letra', 'genero', 'tipo', 'estado', 'fecha', 'filtro', 'orden']
  const parse = html => {
    const page = new DOMParser().parseFromString('', 'text/html')
    const template = page.createElement('template')
    template.innerHTML = html
    return template.content
  }
  const get = async path => parse(await globalThis.getText(path))
  const all = (node, selector) => Array.from(node?.querySelectorAll(selector) || [])
  const clean = s => String(s ?? '').replace(/\s+/g, ' ').trim()
  const labels = new Map([
    ['Accion', 'Acción'], ['Fantasia', 'Fantasía'], ['Historico', 'Histórico'],
    ['Musica', 'Música'], ['Psicologico', 'Psicológico'], ['En emision', 'En emisión'],
    ['Concluido', 'Finalizado'], ['Concluida', 'Finalizada'],
    ['Pelicula', 'Película'], ['Peliculas', 'Películas'], ['Por Estrenar', 'Por estrenar'],
    ['Ovas', 'OVAs'], ['Onas', 'ONAs'], ['Sin genero', 'Todos los géneros'],
    ['Sin año', 'Todos los años'], ['Sin tipo', 'Todos los tipos'], ['Ninguno', 'Todos los estados']
  ])
  const label = s => labels.get(s) || s
  const text = (node, selector) => clean((selector ? node?.querySelector(selector) : node)?.textContent)
  const attr = (node, key) => clean(node?.getAttribute(key))
  const year = s => s.match(/\b(?:19|20)\d{2}\b/)?.[0] || ''
  const pageNum = p => Number.isSafeInteger(+p) && +p > 0 ? +p : 1
  const id = n => /^[1-9]\d*$/.test(n) ? String(n) : ''
  const validSlug = s => typeof s === 'string' && /^[a-z\d._-]+$/i.test(s) && /[a-z\d]/i.test(s)
  const validNumber = n => /^\d+(?:\.\d+)?$/.test(n)
  const image = s => {
    if (!s) return ''
    try {
      const url = new URL(s, root)
      if (![root, 'https://cdn.jkdesa.com'].includes(url.origin) || url.protocol !== 'https:' || url.username || url.password) return ''
      return /\.(?:jpe?g|png|webp|avif|gif)$/i.test(url.pathname) ? url.href : ''
    } catch {
      return ''
    }
  }
  const reference = link => referenceURL(attr(link, 'href'))
  const referenceURL = href => {
    if (!href || href.startsWith('#')) return {}
    try {
      const url = new URL(href, root)
      if (url.origin !== root || url.username || url.password || url.protocol !== 'https:') return {}
      const match = url.pathname.match(/^\/([^/]+)(?:\/(\d+(?:\.\d+)?|pelicula))?\/*$/)
      if (!match || !validSlug(match[1])) return {}
      if(match[2]==='pelicula')return {slug:match[1],number:'1',type:'Película'}
      return {slug: match[1], number: match[2] || ''}
    } catch {
      return {}
    }
  }
  function item(data) {
    if (!validSlug(data.slug) || !clean(data.title)) return null
    const poster = image(data.poster)
    return {
      summary: '', year: '', genres: [], number: '',
      ...data, source:'jk', title: clean(data.title), image: image(data.image) || poster, poster,
      status: label(data.status || ''), type: label(data.type || '')
    }
  }
  const cover = slug => validSlug(slug) ? images + 'image/' + slug + '.jpg' : ''
  const background = node => attr(node, 'data-setbg')
  const metaImage = doc => attr(doc.querySelector('meta[property="og:image"]'), 'content')
  const animeID = doc => id(attr(doc.querySelector('#guardar-anime'), 'data-anime')) || id(scriptMatch(doc, /\/ajax\/episodes\/(\d+)\//))
  function scriptMatch(doc, pattern) {
    for (const script of all(doc, 'script:not([src])')) {
      const found = script.textContent.match(pattern)
      if (found) return found[1]
    }
    return ''
  }
  function cards(doc, selector) {
    return all(doc, selector).map(node => item({
      ...reference(node.querySelector('a')),
      title: text(node, 'h5 a') || attr(node.querySelector('a'), 'title'),
      poster: background(node.querySelector('[data-setbg]')),
      status: text(node, 'li:not([class])'),
      type: text(node, 'li:last-child')
    })).filter(Boolean)
  }
  async function home() {
    const doc = await get('/')
    const schedule = key => all(doc, '#' + key + ' .card a').map(link => {
      const img = link.querySelector('img')
      const ref = reference(link)
      const badge = text(link, '.badge-primary')
      const title = text(link, '.card-title')
      const suffix = ' - ' + ref.number
      return item({
        ...ref, title: key === 'ovas' && title.endsWith(suffix) ? title.slice(0, -suffix.length) : title,
        image: attr(img, 'src'), poster: attr(img, 'data-animepic'),
        type: ref.type || (/^Ep\b/i.test(badge) ? '' : badge), date: text(link, '.badge-secondary')
      })
    }).filter(Boolean)
    const latest = schedule('animes')
    const donghua = schedule('donghuas')
    const ovas = schedule('ovas')
    const posters = new Map([...latest, ...donghua, ...ovas].map(row => [row.slug, row.poster]))
    const featured = all(doc, '.hero__items').map(node => {
      const links = all(node, 'a.slider-show').map(reference)
      const ref = links.find(link => link.number) || links[0] || {}
      return item({
        ...ref, title: text(node, 'h2'), summary: text(node, '.hero__text p'),
        type: ref.type || text(node, '.ainfo span:first-child'), status: text(node, '.ainfo span:last-child'),
        image: background(node), poster: posters.get(ref.slug) || cover(ref.slug)
      })
    }).filter(Boolean)
    const recent = all(doc, '.trending_div .custom_thumb_home').map(thumb => {
      const node = thumb.parentElement
      const date = text(node, '.card-text')
      return item({
        ...reference(thumb.querySelector('a')), title: text(node, '.card-title a'),
        poster: attr(thumb.querySelector('img'), 'src'), type: text(node, '.card-info .badge:last-child'),
        status: text(node, '.card-info .badge:first-child'), date, year: year(date)
      })
    }).filter(Boolean)
    const top = all(doc, '.toplist .card').map(node => item({
      ...reference(node.querySelector('a')), title: text(node, '.card-title'),
      poster: attr(node.querySelector('img'), 'src'), summary: text(node, '.card-synopsis'),
      rank: Number(attr(node.querySelector('[data-rank]'), 'data-rank')), votes: text(node, '.card-badge')
    })).filter(Boolean)
    if (!featured.length && !latest.length && !top.length) throw new Error('No se pudo leer la portada.')
    return {featured, latest, donghua, ovas, recent, top}
  }
  function filtersFrom(doc) {
    return Object.fromEntries(fields.map(key => [key, all(doc, 'select[name="' + key + '"] option').map(option => ({
      value: option.getAttribute('value') ?? text(option), label: label(text(option))
    }))]))
  }
  let filters = filtersFrom(null)
  async function list(params = {}) {
    const q = clean(params.q).replace(/[\\/]+/g, ' ').trim()
    if (q) {
      if (q === '.' || q === '..') return {items: [], page: 1, pages: 1, filters}
      const doc = await get('/buscar/' + encodeURIComponent(q))
      if (!doc.querySelector('.page_directorio')) throw new Error('No se pudo leer la búsqueda.')
      return {items: cards(doc, '.page_directorio .anime__item'), page: 1, pages: 1, filters}
    }
    const query = new URLSearchParams()
    for (const field of fields) if (params[field]) query.set(field, params[field])
    if (pageNum(params.p) > 1) query.set('p', pageNum(params.p))
    const doc = await get('/directorio' + (query.size ? '?' + query : ''))
    const payload = scriptMatch(doc, /\bvar\s+animes\s*=\s*(\{[^\r\n]+\})\s*;?\s*$/m)
    if (!payload) throw new Error('No se pudo leer el catálogo.')
    const data = JSON.parse(payload)
    const items = data.data.map(row => item({
      slug: row.slug, id: id(row.id), title: row.title, poster: row.image,
      summary: clean(row.synopsis), type: clean(row.tipo||row.type), status: clean(row.estado),
      studio: typeof row.studios==='string'?clean(row.studios).slice(0,120):'',
      year: year(clean(row.year)),
      ...((row.isAdult===true||row.adult===true)&&{isAdult:true})
    })).filter(Boolean)
    filters = filtersFrom(doc)
    return {items, page: pageNum(data.current_page), pages: pageNum(data.last_page), filters}
  }
  async function series(slug) {
    if (!validSlug(slug)) throw new Error('Serie no válida.')
    const doc = await get('/' + slug + '/')
    const canonical = attr(doc.querySelector('meta[property="og:url"]'), 'content')
    const target = referenceURL(canonical)
    if (canonical && (target.slug !== slug || target.number)) throw new Error('La ficha corresponde a otra edición.')
    const fields = new Map()
    const key = label => label.normalize('NFD').replace(/[\u0300-\u036f:]/g, '').trim().toLowerCase()
    for (const row of all(doc.querySelector('.anime_data'), 'li')) {
      const label = text(row, 'span')
      fields.set(key(label), text(row).slice(label.length).trim())
    }
    // Older cached pages use a flat list. Current pages pair each term with a
    // definition. Do not let a missing definition shift the remaining metadata.
    for (const term of all(doc, '.anime-meta-list dt')) {
      const definition = term.nextElementSibling
      if (definition?.localName === 'dd') fields.set(key(text(term)), text(definition))
    }
    const latest = reference(doc.querySelector('#uep'))
    const details = item({
      slug, id: animeID(doc), title: text(doc, 'h1.anime-title') || text(doc, '.anime_info h3'),
      poster: attr(doc.querySelector('.anime_pic img'), 'src') || metaImage(doc),
      summary: text(doc, '.anime-synopsis') || text(doc, '.anime_info p.scroll'), type: fields.get('tipo') || '',
      premiereDate: fields.get('estreno') || fields.get('emitido') || '',
      status: fields.get('estado') || '', year: year(fields.get('ano') || fields.get('emitido') || fields.get('estreno') || fields.get('temporada') || ''),
      genres: (fields.get('generos') || '').split(/\s*,\s*/).filter(Boolean).map(label),
      duration: /\d/.test(fields.get('duracion')) ? fields.get('duracion') : '',
      studio: fields.get('studios') || fields.get('estudio') || '',
      total: (latest.slug === slug && Number(latest.number)) || parseInt(fields.get('episodios'), 10) || 0
    })
    if (!details?.id) throw new Error('No se pudo leer la ficha de la serie.')
    const score=(text(doc,'.anime_info .anime-score-value')||fields.get('puntuacion'))?.match(/^(\d{1,2}(?:[.,]\d{1,2})?)(?:\s*\/\s*10)?$/)?.[1]
    const value=Number(score?.replace(',','.'))
    if(value>=1&&value<=10)details.rating={score:value,scale:10}
    const alt=text(doc,'.anime-alt-title')||text(doc,'.anime_info h3 + span')
    if(alt&&alt!==details.title&&alt.length<=220)details.originalTitle=alt
    const related = all(doc, '#aditional ~ a').map(link => {
      const ref = reference(link)
      const title = text(link)
      const type = title.match(/\(([^()]+)\)$/)?.[1] || ''
      return item({...ref, title: title.replace(/\s*\([^()]+\)$/, ''), type, poster: cover(ref.slug)})
    })
    const recommendations = cards(doc, '#relacionados .anime__item')
    const seen = new Set([slug])
    details.seriesLinks=related.filter(Boolean)
    details.related = [...related, ...recommendations].filter(row => {
      if (!row || seen.has(row.slug)) return false
      seen.add(row.slug)
      return true
    })
    return details
  }
  async function episodes(series, page = 1) {
    const {slug, title, poster} = series
    if (!validSlug(slug) || !id(series.id)) throw new Error('Serie no válida.')
    const data = JSON.parse(await globalThis.getText('/ajax/episodes/' + series.id + '/' + pageNum(page)))
    if (!Array.isArray(data?.data)) throw new Error('No se pudo leer la lista de episodios.')
    const items = data.data.map(row => {
      if (!validNumber(row.number)) return null
      const filename = clean(row.image)
      const thumb = /^[\w.-]+$/.test(filename) ? images + 'video/image_thumb/' + filename : image(filename)
      return item({
        slug, title: title || row.title, poster: poster || cover(slug), image: thumb, number: String(row.number),
        id: id(series.id), episodeId: id(row.id), date: clean(row.timestamp),
        type: series.type, year: series.year || '', total: Number(data.total) || 0
      })
    }).filter(Boolean)
    return {items, total: Number(data.total) || 0, pages: pageNum(data.last_page)}
  }
  async function episode(slug, number) {
    if (!validSlug(slug) || !validNumber(number)) throw new Error('Episodio no válido.')
    const doc = await get('/' + slug + '/' + number + '/')
    return readEpisode(slug,number,doc)
  }
  function readEpisode(slug, number, doc) {
    const current = doc.querySelector('#marcar_visto')
    const total = scriptMatch(doc, /\bpaginationEps\(\s*(\d+)\s*\)/)
    const details = item({
      slug, number: String(number), id: animeID(doc),
      title: attr(current, 'data-title') || text(doc, '.video_i a'),
      summary: text(doc, '.video_i p'), poster: attr(doc.querySelector('.video_t img'), 'src'),
      image: metaImage(doc), total: Number(total) || parseInt(text(doc, '.video_i span'), 10) || 0,
      prev: '', next: ''
    })
    if (!details?.id || !doc.querySelector('#video_box')) throw new Error('Episodio no disponible.')
    if(doc.URL===root+'/'+slug+'/pelicula/'&&String(number)==='1')details.type='Película'
    else delete details.type
    for (const link of all(doc, '.anime_slug a')) {
      const ref = reference(link)
      if (ref.slug !== slug || !ref.number) continue
      if (link.querySelector('.ti-chevron-left') || /Anterior/i.test(text(link))) details.prev = ref.number
      if (link.querySelector('.ti-chevron-right') || /Siguiente/i.test(text(link))) details.next = ref.number
    }
    return details
  }
  globalThis.JKCatalog = {home, list, series, episodes, episode, readEpisode}
})()
