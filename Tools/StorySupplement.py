"""Hechos de ediciones generales aún sin cobertura fiable en el índice de búsqueda."""
import argparse
from collections import Counter
from contextlib import closing
import csv
from hashlib import sha256
import json
from pathlib import Path
import re
import sqlite3
import sys

sys.dont_write_bytecode = True
import StoryTerms as terms
import StoryTags as tags
import index as catalog

RESOURCES = terms.ROOT / 'Resources'
OFFSET = 1_000_000
# Estas etiquetas pueden describir una escena o un tema de una obra de otro
# género. Solo se permite la ficha si además pasa las verificaciones del CSV.
# Las etiquetas en sí nunca se incluyen en el suplemento.
INCIDENTAL = {'ecchi', 'sex', 'pornography', 'netorare'}
# En dramas y comedias con clasificación por violencia o lenguaje, las
# menciones de acoso o discriminación describen problemas sociales.
SOCIAL_ISSUE = re.compile(r'\bsexual (?:harassment|discrimination|abuse|assault)\b',re.I)
VIOLENCE = 'R - 17+ (violence & profanity)'
EXCLUDE = re.compile(r'\b(?:enjo[ -]?kousai|whipping|nipples?|lewd|seduc\w*|perv\w*|voyeur\w*|'
                     r'kinky|assault|bondage|sex\w*|molest\w*|rape\w*|fetish\w*|dominatrix|thighs?)\b', re.I)


def explicit(value):
    return (catalog.EXCLUDE.search(value) or tags.ADULT.search(value)
            or tags.EXPLICIT_TITLE.search(value) or terms.RESTRICTED.search(value.lower())
            or EXCLUDE.search(value))


def safe_name(value):
    return (catalog.safe(value) and 2 <= len(value) <= 100 and len(catalog.key(value)) > 1
            and value.upper() != 'UNKNOWN' and not explicit(value)
            and not re.search(r'\\|\d{7,}', value))


def covered(raw):
    uri = (RESOURCES / 'NekoIndex.sqlite').as_uri() + '?mode=ro&immutable=1'
    with closing(sqlite3.connect(uri, uri=True)) as db:
        meta = dict(db.execute('SELECT name,value FROM meta'))
        if (raw['lastUpdate'] != meta['date'] or raw['license']['url'] != meta['license']
                or len(raw['data']) != int(meta['records']) or int(meta['cards']) >= OFFSET):
            raise ValueError('Comprueba la edición de NekoIndex y el espacio de identificadores')
        facts = list(db.execute('SELECT mal,ani,primary_name,yr,kind,links FROM facts'))
        names = {(title,year,tags.FORMATS[kind]) for _,_,title,year,kind,n in facts if n >= 2}
        mal = {m for m,*_ in facts if m}
        ani = {a for _,a,*_ in facts if a}
    resource = (RESOURCES / 'story-tags.js').read_text(encoding='utf-8')
    if '· ' + meta['date'] + ' ·' not in resource.splitlines()[0]:
        raise ValueError('StoryTags no corresponde a la misma edición')
    for _,name,year,kind,_ in json.loads(resource.split('=>',1)[1]):
        names.add((catalog.key(name),year,kind))
    return mal,ani,names


def validated_rows(path):
    if sha256(path.read_bytes()).hexdigest() != terms.REVIEWED:
        raise ValueError('Revisa la instantánea de Anime Dataset 2023')
    rows = {}
    with path.open('r',encoding='utf-8-sig',newline='') as stream:
        for row in csv.DictReader(stream):
            identity = terms.identity(row)
            if not identity or row['Rating'] not in terms.LEXICAL_RATINGS:
                continue
            if row['Status'] not in ('Finished Airing', 'Currently Airing'):
                continue
            if row['Genres'] == 'UNKNOWN' or any(explicit(row[k]) for k in ('Genres','Name','Other name','English name')):
                continue
            if identity in rows:
                raise ValueError('Identidad ambigua en el CSV')
            rows[identity] = row
    return rows


def project(aod, csv_path):
    data = aod.read_bytes()
    if sha256(data).hexdigest() != tags.REVIEWED:
        raise ValueError('Revisa la edición de anime-offline-database')
    raw = json.loads(data)
    mal,ani,names = covered(raw)
    rows = validated_rows(csv_path)
    entries = []
    for row in raw['data']:
        fmt = row['type']
        year = row['animeSeason'].get('year') or 0
        kind = tags.FORMATS.get(fmt)
        if not kind or row['status'] not in ('FINISHED','ONGOING') or not 1900 < year <= int(raw['lastUpdate'][:4]):
            continue
        title = catalog.clean(row['title'])
        key = (catalog.key(title),year,kind)
        if key in names or not safe_name(title):
            continue
        refs = [m for url in row['sources'] if (m := catalog.SOURCE.fullmatch(url))]
        ids = {m[1]:int(m[2]) for m in refs}
        mid,aid = ids.get('myanimelist.net',0),ids.get('anilist.co',0)
        if not mid or mid in mal or aid in ani or len(ids) != len(refs):
            continue
        other = rows.get((mid,year,fmt))
        if not other:
            continue
        aliases = [catalog.clean(name) for name in row['synonyms']]
        equivalents = {catalog.key(name) for name in (title,*aliases)}
        csv_names = [catalog.clean(other[k]) for k in ('Name','English name','Other name')]
        if not any(catalog.key(n) in equivalents for n in csv_names if safe_name(n)):
            continue
        labels = set(row['tags']) - INCIDENTAL
        synopsis = other['Synopsis']
        if other['Rating'] == VIOLENCE:
            synopsis = SOCIAL_ISSUE.sub(' ',synopsis)
            labels = {t for t in labels if not t.endswith(' fetish')}
        if any(tags.ADULT.search(t) or catalog.EXCLUDE.search(t) for t in labels):
            continue
        safe_tags = {}
        for label in sorted(labels):
            if tags.keep(label) and not explicit(label) and not terms.OMIT.intersection(label.split()):
                safe_tags.setdefault(catalog.key(label),label)
        words = terms.vocabulary(synopsis)
        words = {w for w in words if not explicit(w)}
        if not safe_tags or len(words) < 4:
            continue
        facets = labels | {g.strip().lower() for g in other['Genres'].split(',')}
        genres = sorted(g for g,keys in catalog.GENRES.items() if facets.intersection(keys.split('|')))
        if not genres:
            continue
        seen = {key[0]}
        alternatives = []
        for name in csv_names + aliases:
            code = catalog.key(name)
            if safe_name(name) and code not in seen and (code,year,kind) not in names:
                alternatives.append(name)
                seen.add(code)
        studios = [name for name in row['studios'] if safe_name(name)][:2]
        duration = row.get('duration') or {}
        minutes = round(duration.get('value',0)/60) if duration.get('unit') == 'SECONDS' else 0
        rid = OFFSET + mid
        card = dict(id=rid,idMal=mid,anilist=aid,title=title,aliases=alternatives[:24],
                    year=year,type=fmt,genres=genres,studios=studios,minutes=minutes if 1<=minutes<=720 else 0)
        facts = catalog.fact_row(rid,row,card)
        if facts['links'] < 2 or not facts['episodes']:
            continue
        if other['Episodes'] != 'UNKNOWN' and float(other['Episodes']) != facts['episodes']:
            continue
        members = int(other['Members']) if re.fullmatch(r'[1-9]\d{0,8}', other['Members']) else 0
        card.update(episodes=facts['episodes'],sources=facts['links'],picture=facts['poster'],kind=kind,
                    status=facts['status'],origin=facts['origin'],season=facts['season'],
                    tags=safe_tags,words=words,members=members)
        entries.append(card)
        mal.add(mid)
        if aid:
            ani.add(aid)
        names.add(key)

    term_count = Counter(w for card in entries for w in card['words'])
    tag_count = Counter(k for card in entries for k in card['tags'])
    for card in entries:
        labels = card['tags']
        ranked = sorted(labels,key=lambda k:(tag_count[k],k))
        card['tags'] = [labels[k] for k in ranked[:tags.LIMIT]]
        words = sorted(card['words'],key=lambda w:(term_count[w],w))[:96]
        card['words'] = ' '.join(sorted(words))
    return raw['lastUpdate'], sorted(entries,key=lambda card:card['id'])


def write(aod, csv_path, target):
    date,entries = project(aod,csv_path)
    if not entries:
        raise ValueError('Ninguna edición verificada')
    payload = json.dumps(entries,ensure_ascii=True,separators=(',',':')).replace('<',r'\u003c').replace('>',r'\u003e')
    target.write_text(f'// manami-project · {date} · Anime Dataset 2023 · dbdmobile · ODbL 1.0 · DbCL 1.0 · NekoIndex.LICENSE · Tools/StorySupplement.md\n'
                      f';globalThis.NekoStorySupplement=()=>{payload}\n',encoding='utf-8')
    print(len(entries),'fichas,',target.stat().st_size,'bytes',Counter(c['type'] for c in entries))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('aod',type=Path)
    parser.add_argument('source',type=Path)
    parser.add_argument('target',type=Path,nargs='?',default=RESOURCES/'story-supplement.js')
    opts = parser.parse_args()
    write(opts.aod,opts.source,opts.target)
