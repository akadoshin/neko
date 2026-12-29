;(() => {
  'use strict'

  const ink = '#1c1528', paper = '#fff6e7', gold = '#ffcf55', coral = '#ff744a'
  const path = (color, d, width = 0, stroke = ink) =>
    '<path fill="' + color + '" d="' + d + '"' + (width ? ' stroke="' + stroke + '" stroke-width="' + width + '"' : '') + '/>'
  const line = (d, width = 3, color = ink) => path('none', d, width, color)
  const dot = (x, y, r, color, width = 0) =>
    '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + color + '" stroke="' + ink + '" stroke-width="' + width + '"/>'
  const tilt = (angle, art) => '<g transform="rotate(' + angle + ' 36 36)">' + art + '</g>'
  const shine = (x, y, size, color = paper) =>
    '<g transform="translate(' + x + ' ' + y + ') scale(' + size / 10 + ')">' +
    path(color, 'M0-10Q1-1 9 0Q1 1 0 10Q-1 1-9 0Q-1-1 0-10Z') + '</g>'
  const bead = (x, y, color) =>
    '<g transform="translate(' + x + ' ' + y + ')">' +
    path(color, 'M-7 0L-3-4H3L7 0L3 4H-3Z', 2.3) + line('M-2-1h3', 1.7, paper) + '</g>'

  const art = {
    pocket: tilt(-5,
      path(ink, 'M11 36Q11 21 17 7Q18 3 22 6L31 14Q37 13 42 14L53 6Q56 4 57 8Q62 23 61 37L35 49Z', 3.6, paper) +
      shine(26, 25, 11) +
      path(coral, 'M43 26Q48 16 55 23Q50 23 45 28Q42 30 43 26M34 29Q37 28 40 29L37 33Z') +
      path('#db4051', 'M7 36H65L61 58Q36 73 12 58Z', 3.5) +
      path(coral, 'M10 38H60L56 56Q35 67 14 56Z') +
      path('#ff9872', 'M7 35H65L64 43H8Z', 3) +
      path(paper, 'M14 38C14 27 28 28 28 38C28 46 14 46 14 38ZM45 38C45 28 59 27 59 38C59 46 45 46 45 38Z', 2.8) +
      line('M18 38v3m5-3v3m27-3v3m5-3v3', 1.8) +
      path(paper, 'M36 58L30 52C26 47 34 45 36 50C39 45 46 48 42 52Z')
    ) + shine(8, 16, 7, gold),

    yen: dot(35, 40, 28, '#f58d29', 3.6) +
      line('M12 46V54M18 52V60M26 56V65M35 57V66M44 56V65M52 52V60M58 46V54', 2.3, '#913a35') +
      dot(35, 31, 28, gold, 3.6) +
      dot(35, 31, 21.5, '#ed9328', 2.3) +
      path('#ffe07b', 'M15 32Q19 13 37 13Q49 13 55 26Q58 44 38 51Q19 53 15 32Z') +
      tilt(-12, line('M25 19L36 32L47 19M36 32V45M25 32H47M26 39H46', 4.6)) +
      shine(57, 15, 13) + shine(65, 6, 4, gold) + shine(10, 50, 6),

    time: dot(33, 31, 26, '#ff6357', 3.3) +
      path('#ffa760', 'M9 34H57Q54 53 32 55Q12 53 9 34Z') +
      line('M4 28H20M44 20H66M54 14H61', 3.4, paper) +
      path('#6689ee', 'M3 54Q20 40 27 24L40 24Q48 41 66 53Q41 58 3 54Z', 3.5) +
      path('#4b54b8', 'M26 53L37 29L52 53Z') +
      path(paper, 'M18 39Q23 32 27 24H40L49 39L39 36L34 42L29 36Z', 2.8) +
      line('M9 60H30M35 60H36', 3.3, '#99ceff') +
      dot(53, 51, 15, gold, 3.4) + dot(53, 51, 11, paper) +
      line('M53 44V51L59 54', 3.4),

    words: tilt(-8,
      path('#229d9e', 'M11 15Q11 7 19 7H59V63H18Q11 63 11 56Z', 3.5) +
      path(paper, 'M18 51H59Q56 56 59 62H18C10 62 10 51 18 51Z', 2.8) +
      path('#56e4cc', 'M18 7H60V51H18Z', 3.2) +
      path('#94f5db', 'M20 9H45L20 34Z') +
      line('M23 57H41', 2, '#c8a899') +
      path('#ff5c72', 'M42 55H52V67L47 63L42 67Z', 2.3) +
      line('M28 21Q39 22 48 19M37 15Q32 32 38 42M45 25C43 34 27 47 27 37C27 28 49 22 51 33Q53 40 45 43', 3.9)
    ) + shine(57, 10, 9),

    numbers: tilt(8,
      path('#53447a', 'M9 8H64V63H9Z', 3.5) +
      line('M21 13V59M35 13V59M49 13V59', 3, '#e2c6ff') +
      path('#b894ff', 'M6 8H62V60H6ZM12 14V54H56V14Z', 3) +
      path('#cfa8ff', 'M10 25H58V30H10Z', 2.5) +
      bead(21, 19, gold) + bead(35, 20, '#ff8fa7') + bead(49, 19, gold) +
      bead(21, 35, '#ff8fa7') + bead(21, 49, '#ff8fa7') +
      bead(35, 41, gold) + bead(35, 49, gold) +
      bead(49, 35, '#ff8fa7') + bead(49, 43, '#ff8fa7') +
      line('M11 11H24M28 11H29', 2, paper)
    ) + shine(61, 12, 8, gold),

    marathon: tilt(-8,
      path('#ffe39b', 'M10 34Q0 25 11 19Q9 10 20 12C22 3 33 3 36 10C43 3 52 11 50 17Q62 17 56 31Z', 3.4) +
      path(paper, 'M11 25Q12 19 18 20Q14 14 24 15Q26 6 33 13L30 18Q24 16 24 24ZM36 17Q44 8 47 17Q41 16 40 21Z') +
      line('M23 25q2-6 8-4M40 24q4-5 8-1', 2.5, '#d88428') +
      path('#ff5962', 'M8 28H58L51 63H14Z', 3.6) +
      path(paper, 'M16 30H24L27 61H21ZM31 30H38L37 61H32ZM45 30H51L46 61H42Z') +
      path('#ff8c77', 'M6 27H60V34H6Z', 3)
    ) + path(gold, 'M48 30H58V37H48Z', 3) + line('M63 41l3-4', 3.5) +
      dot(53, 51, 15, '#76dccf', 3.4) +
      path(paper, 'M53 40A11 11 0 1 0 63 56L53 51Z') +
      line('M53 51L60 45', 3.5),

    era: tilt(5,
      path('#eaa07c', 'M8 13H62V58L55 65H8Z', 3.5) +
      path(paper, 'M8 11H62V47L50 58H8Z', 3) +
      path('#ff637a', 'M8 11H62V25H8Z', 3) +
      path('#ffd779', 'M16 16V8Q16 2 22 5Q24 6 24 9V16C24 21 16 21 16 16ZM46 16V8Q46 2 52 5Q54 6 54 9V16C54 21 46 21 46 16Z', 2.6) +
      path('#ffbd92', 'M50 58V47H62Z', 2.6) +
      line('M27 30l-5 8M26 33H46M35 34V53M26 46V40H44M21 47H48', 3.6)
    ) + shine(9, 50, 8, gold)
  }

  globalThis.NekoPocketArt = (name, size = 40) => {
    const key = Object.prototype.hasOwnProperty.call(art, name) ? name : 'pocket'
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('class', 'npk-art npk-art-' + key)
    svg.setAttribute('aria-hidden', 'true')
    svg.setAttribute('focusable', 'false')
    svg.setAttribute('width', size)
    svg.setAttribute('height', size)
    svg.setAttribute('viewBox', '0 0 72 72')
    svg.setAttribute('stroke-linecap', 'round')
    svg.setAttribute('stroke-linejoin', 'round')
    svg.innerHTML = art[key]
    return svg
  }
})()
