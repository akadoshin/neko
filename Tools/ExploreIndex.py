"""Build Explore's offline, profile-independent projection of public directory metadata."""
import argparse
import collections
from contextlib import closing
import csv
import datetime
from hashlib import sha256
import json
from pathlib import Path
import re
import sqlite3
import subprocess
import sys
import time

sys.dont_write_bytecode = True
import index as catalog
import StoryTags as tags
import StoryTerms as terms

ROOT = Path(__file__).resolve().parents[1]
FORMATS = {'animes':'TV', 'peliculas':'MOVIE', 'onas':'ONA', 'ovas':'OVA', 'especiales':'SPECIAL'}
LABELS = {'TV':'Serie', 'MOVIE':'Película', 'ONA':'ONA', 'OVA':'OVA', 'SPECIAL':'Especial'}
FIELDS = ('title','slug','url','image','type','estado','isAdult','adult','year')
MAX_PAGES = 250


def page_at(directory, kind, page, fetch):
    file = directory / (kind + str(page))
    if not file.exists():
        if not fetch:
            raise FileNotFoundError(file)
        url = f'https://jkanime.net/directorio?tipo={kind}&filtro=popularidad&p={page}'
        time.sleep(1)
        text = subprocess.check_output(['curl','-fsS','--max-time','12','--max-filesize','330000',url]).decode()
    else:
        text = file.read_text(encoding='utf8')
    match = re.search(r'\bvar\s+animes\s*=\s*(\{[^\r\n]+\})', text)
    if not match:
        raise ValueError(file)
    payload = json.loads(match[1])
    if payload.get('current_page') != page or not 0 < len(payload['data']) <= 30:
        raise ValueError(file)
    if not file.exists():
        data = [{k:r.get(k) for k in FIELDS if k in r} for r in payload['data']]
        saved = dict(current_page=page, last_page=payload['last_page'], data=data)
        file.write_text('var animes = ' + json.dumps(saved), encoding='utf8')
    return payload


def listing(directory, kinds, fetch):
    for kind in kinds:
        first = page_at(directory, kind, 1, fetch)
        last = first.get('last_page')
        if last is None:  # Older cached snapshots did not keep last_page.
            last = max(int(f.name[len(kind):]) for f in directory.glob(kind+'*') if f.name[len(kind):].isdigit())
        if not 1 <= last <= MAX_PAGES:
            raise ValueError('Unexpected page count')
        print(kind, last, 'pages', flush=True)
        for page in range(1,last+1):
            payload = first if page == 1 else page_at(directory, kind, page, fetch)
            if page < last and len(payload['data']) != 30:
                raise ValueError('Incomplete listing')
            for row in payload['data']:
                yield FORMATS[kind],row


def editions(aod):
    data = aod.read_bytes()
    if sha256(data).hexdigest() != tags.REVIEWED:
        raise ValueError('Verify the public database release')
    raw = json.loads(data)
    uri = (ROOT/'Resources/NekoIndex.sqlite').as_uri() + '?mode=ro&immutable=1'
    with closing(sqlite3.connect(uri,uri=True)) as db:
        date = db.execute("SELECT value FROM meta WHERE name='date'").fetchone()[0]
        if date != raw['lastUpdate']:
            raise ValueError('Different metadata releases')
        records = {rid:(json.loads(card),conflict)
                   for rid,card,conflict in db.execute('SELECT c.id,c.json,f.conflict FROM cards c LEFT JOIN facts f USING(id)')}
    # StorySupplement includes independently reviewed editions missing from the general index.
    extra = json.loads((ROOT/'Resources/story-supplement.js').read_text(encoding='utf8').split('=>',1)[1])
    supplements = {(row['title'],row['year'],row['type'],row['idMal']):row for row in extra}
    rid = 0
    for row in raw['data']:
        name = catalog.clean(row['title'])
        kind = row['type']
        year = row['animeSeason'].get('year') or 0
        labels = set(row['tags'])
        if row['status'] == 'UPCOMING' or year > int(date[:4]) or kind == 'UNKNOWN':
            continue
        if not catalog.safe(name) or 'sex' in labels or any(catalog.EXCLUDE.search(t) for t in labels):
            mid = next((int(m[2]) for url in row['sources'] if (m := catalog.SOURCE.fullmatch(url))
                        and m[1]=='myanimelist.net'),None)
            card = supplements.get((name,year,kind,mid))
            if not card:
                continue
            card['themes'] = sorted(t for t,keys in catalog.THEMES.items() if labels.intersection(keys.split('|')))
            conflict = False
        else:
            rid += 1
            card,conflict = records[rid]
            if (card['title'],card['year'],card['type']) != (name,year,kind):
                raise ValueError(f'Different catalog edition at {rid}')
            if kind in tags.FORMATS and conflict is None:
                continue  # Non-canonical edition, as resolved by NekoIndex.
            if any(tags.ADULT.search(t) for t in labels):
                continue
        if year < 1901 or row['status'] not in ('FINISHED','ONGOING') or not safe(name):
            continue
        fact = catalog.fact_row(rid,row,card)
        if fact['links'] < 2 or not (fact['mal'] or fact['ani']):
            continue
        fact['conflict'] = conflict
        card['median'] = (row.get('score') or {}).get('median')
        card['motifs'] = [t for t,keys in catalog.MOTIFS.items() if labels.intersection(keys.split('|'))]
        yield card,fact
    if rid != len(records):
        raise ValueError('Incomplete metadata')


def safe(value):
    return (catalog.safe(value) and catalog.key(value) and not tags.ADULT.search(value)
            and not tags.EXPLICIT_TITLE.search(value) and not terms.RESTRICTED.search(value.lower()))


def directory_entry(row,kind):
    slug = row['slug']
    if not re.fullmatch(r'[a-z0-9][a-z0-9._-]{0,155}',slug) or not safe(slug):
        return False
    if row.get('url') != f'https://jkanime.net/{slug}/' or row.get('image') != f'https://cdn.jkdesa.com/assets/images/animes/image/{slug}.jpg':
        return False
    if row.get('adult') or row.get('isAdult') or not safe(row['title']):
        return False
    return row['type'].upper() == kind and catalog.key(row['estado']) in ('concluido','enemision')


def link(entries,by_name):
    # Prefer the principal spelling. A remake with the same name and no date is ambiguous.
    for kind,row in entries:
        if not directory_entry(row,kind):
            continue
        title = catalog.clean(row['title'])
        name = catalog.key(re.sub(r'\s*\((?:'+kind+r'|Original)\)$','',title,flags=re.I))
        matches = by_name.get((kind,name),[])
        dated = re.search(r'\s*\(((?:19|20)\d\d)\)$',title)
        if dated and not matches:
            name = catalog.key(title[:dated.start()])
            matches = by_name.get((kind,name),[])
        years = {str(v) for v in [row.get('year'),dated and dated[1]] if v}
        if years:
            matches = [pair for pair in matches if {str(pair[0]['year'])} == years]
        primary = [pair for pair in matches if pair[1]['primary_name'] == name]
        candidates = primary or matches
        if len(candidates) == 1:
            yield title,row,*candidates[0]


def mal_data(file):
    if sha256(file.read_bytes()).hexdigest() != terms.REVIEWED:
        raise ValueError('Verify the MAL snapshot')
    rows = {}
    with file.open(encoding='utf-8-sig',newline='') as stream:
        for row in csv.DictReader(stream):
            key = terms.identity(row)
            if key:
                rows[key] = row if key not in rows else None
    return rows


def alternatives(title,card,mal):
    seen = {catalog.key(title)}
    names = [card['title']]
    if mal:
        names.extend(mal[k] for k in ('English name','Name','Other name') if mal[k]!='UNKNOWN')
    for alias in names + card['aliases']:
        name = catalog.clean(alias)
        key = catalog.key(name)
        if key not in seen and safe(name) and 2 <= len(key) <= 110:
            seen.add(key)
            yield name


def studio_name(name):
    return re.sub(r'(?:[, ]+|\.)(?:corp|inc|co\.?,? *ltd|k\.k|ltd)\.?$', '', name, flags=re.I).strip()


def studio_labels(mal):
    # Preserve the most frequent public spelling when the CSV confirms the same studio.
    choices = collections.defaultdict(collections.Counter)
    for row in mal.values():
        if not row or row['Rating'] not in terms.RATINGS:
            continue
        for value in row['Studios'].split(', '):
            if value != 'UNKNOWN' and safe(value):
                label = studio_name(value)
                choices[catalog.key(label)][label] += 1
    return {key:c.most_common(1)[0][0] for key,c in choices.items()}


# Las fechas de emisión del directorio permiten desambiguar homónimos y
# contrastar estrenos posteriores al corte de la base de datos de julio.
MONTHS = 'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split()
JK_GENRES = {catalog.key(g): g for g in catalog.GENRES}
JK_GENRES.update({'scifi':'Ciencia ficción', 'cosasdelavida':'Recuentos de la vida', 'thriller':'Suspenso'})


def release(entry):
    match = re.search(r'\b(\d{1,2}) de ([a-z]+) de (\d{4})\b',entry.get('emitido','').lower())
    if match and match[2] in MONTHS:
        try:
            return datetime.date(int(match[3]),MONTHS.index(match[2])+1,int(match[1]))
        except ValueError:
            return None


def checked_details(file,as_of):
    data = json.loads(file.read_text(encoding='utf8'))
    snapshot = datetime.date.fromisoformat(data['asOf'])
    if snapshot > as_of:
        raise ValueError('Detail snapshot is newer than the requested date')
    details = {}
    for entry in data['rows']:
        ref = re.fullmatch(r'https://jkanime\.net/([a-z0-9][a-z0-9._-]{0,155})/',entry['url'])
        if not ref or ref[1] in details:
            raise ValueError('Invalid or duplicate public detail')
        dt = release(entry)
        if dt and dt<=snapshot and safe(ref[1]) and safe(entry['title']) and safe(entry['generos']):
            details[ref[1]] = (dt,entry)
    return details


def written(value):
    # Se conserva el ordinal de temporada. Solo se normaliza la forma de escribirlo.
    value = re.sub(r'\s*\((TV|Original)\)', '',value,flags=re.I)
    value = re.sub(r'(\d+)(?:nd|st|th|rd) season|season (\d+)',lambda m:m[1] or m[2],value,flags=re.I)
    return re.sub('ou|oo','o',catalog.key(value))


def recent_editions(aod,as_of):
    # Este recorrido usa el mismo archivo AOD verificado en editions(). Una
    # producción anunciada necesita confirmación de emisión en la ficha actual.
    data = aod.read_bytes()
    if sha256(data).hexdigest() != tags.REVIEWED:
        raise ValueError('Verify the public database release')
    raw = json.loads(data)
    for row in raw['data']:
        year = row['animeSeason'].get('year')
        title,kind = catalog.clean(row['title']),row['type']
        if row['status']!='UPCOMING' or kind not in LABELS or not year or year>as_of.year:
            continue
        labels = set(row['tags'])
        if (not safe(title) or 'sex' in labels or any(tags.ADULT.search(s) or catalog.EXCLUDE.search(s)
                or tags.EXPLICIT_TITLE.search(s) for s in labels)):
            continue
        names = [catalog.clean(s) for s in row['synonyms'] if safe(s)]
        def labels_for(mapping):
            return [name for name,keys in mapping.items() if labels.intersection(keys.split('|'))]
        card = dict(title=title,year=year,type=kind,aliases=names[:24],genres=labels_for(catalog.GENRES),
                    themes=labels_for(catalog.THEMES),motifs=labels_for(catalog.MOTIFS),minutes=0,median=None,
                    studios=[s for s in row.get('studios',[]) if safe(s)][:2])
        fact = catalog.fact_row(0,row,card)
        if fact['links']>=2 and (fact['mal'] or fact['ani']):
            yield card,fact


def additional(entries,by_name,details,aod,as_of):
    normalized = collections.defaultdict(dict)
    visited = set()
    years = {dt.year for dt,_ in details.values()}
    for matches in by_name.values():
        for card,fact in matches:
            ref = (card['type'],card['year'],fact['primary_name'],fact['mal'],fact['ani'])
            if card['year'] not in years or ref in visited:
                continue
            visited.add(ref)
            for name in [card['title']]+card['aliases']:
                normalized[card['type'],card['year'],written(name)][ref] = (card,fact)
    upcoming = collections.defaultdict(list)
    for card,fact in recent_editions(aod,as_of):
        for name in {catalog.key(s) for s in [card['title']]+card['aliases']}:
            upcoming[card['type'],card['year'],name].append((card,fact))
    for kind,row in entries:
        if not directory_entry(row,kind):
            continue
        title = catalog.clean(row['title'])
        key = catalog.key(title)
        if row['slug'] not in details:
            # Un sufijo como «(Movie)» puede formar parte del nombre oficial.
            if re.search(r'\('+kind+r'\)$',title,re.I):
                candidates = [pair for pair in by_name[kind,key] if pair[1]['primary_name']==key]
                if len(candidates)==1 and (not row.get('year') or str(row['year'])==str(candidates[0][0]['year'])):
                    yield title,row,*candidates[0]
            continue
        dt,detail = details[row['slug']]
        if (detail['url']!=row['url'] or catalog.key(detail['title'])!=key
                or catalog.key(detail['tipo'])!=catalog.key(LABELS[kind])
                or catalog.key(detail['estado'])!=catalog.key(row['estado'])):
            continue
        years = [row.get('year'),*re.findall(r'\(((?:19|20)\d{2})\)$',title)]
        if any(str(y)!=str(dt.year) for y in years if y):
            continue
        exact = [pair for pair in by_name[kind,key] if pair[0]['year']==dt.year]
        pending = upcoming[kind,dt.year,key]
        if pending and exact:
            continue
        candidates = exact or pending
        if not candidates and not by_name[kind,key] and len(key)>=5:
            candidates = list(normalized.get((kind,dt.year,written(title)),{}).values())
        if len(candidates)>1:
            alt = catalog.key(detail.get('alt',''))
            candidates = [pair for pair in candidates if alt and alt!=key and
                          alt in {catalog.key(n) for n in [pair[0]['title']]+pair[0]['aliases']}]
        if len(candidates)!=1:
            continue
        card,fact = candidates[0]
        genres = {JK_GENRES[catalog.key(s)] for s in detail['generos'].split(',') if catalog.key(s) in JK_GENRES}
        if pending and (not genres or not re.fullmatch(r'[1-9]\d*',detail.get('episodios',''))):
            continue
        card = dict(card,genres=sorted(set(card['genres'])|genres))
        if pending:
            duration = re.fullmatch(r'(\d{1,3}) min\.?(?: por episodio)?',detail.get('duracion',''))
            if duration and 1<=int(duration[1])<=720:
                card['minutes'] = int(duration[1])
        if detail.get('episodios','').isdigit() and int(detail['episodios'])!=fact['episodes']:
            fact = dict(fact,conflict=True)
        yield title,row,card,fact


def project(directory,aod,csv_file,fetch,details=None,as_of=None):
    by_name = collections.defaultdict(list)
    for card,fact in editions(aod):
        for key in {catalog.key(n) for n in [card['title']]+card['aliases']}:
            by_name[card['type'],key].append((card,fact))
    rows = mal_data(csv_file)
    studios = studio_labels(rows)
    seen = set()
    entries = list(listing(directory,FORMATS,fetch))
    def resolved():
        yield from link(entries,by_name)
        if details:
            remaining = ((k,r) for k,r in entries if ('slug',r['slug']) not in seen)
            yield from additional(remaining,by_name,details,aod,as_of)
    for title,entry,card,fact in resolved():
        kind,year = card['type'],card['year']
        keys = {('slug',entry['slug']),('name',kind,year,catalog.key(title)),('edition',kind,year,fact['primary_name'])}
        keys.update((k,fact[k]) for k in ('mal','ani') if fact[k])
        if not keys.isdisjoint(seen):
            continue
        mal = rows.get((fact['mal'],year,kind))
        if mal and mal['Rating']=='UNKNOWN' and mal['Status']=='Not yet aired':
            mal = None  # The older snapshot predates classification and release.
        if mal:
            if mal['Rating'] not in terms.RATINGS or tags.ADULT.search(mal['Genres']):
                continue
            known = {catalog.key(n) for n in [card['title']]+card['aliases']}
            if not any(catalog.key(mal[k]) in known for k in ('Name','Other name','English name')):
                mal = None
        seen.update(keys)
        if mal:
            codes = set(mal['Genres'].lower().split(', '))
            extra = {g for g,terms_for_genre in catalog.GENRES.items() if codes.intersection(terms_for_genre.split('|'))}
            if extra.difference(card['genres']):
                card = dict(card,genres=sorted(set(card['genres'])|extra))
        studio = studio_name(next((s for s in card['studios'] if safe(s)),''))
        label = studios.setdefault(catalog.key(studio), studio.title())
        # A changing or contested episode count cannot serve as a completed total.
        finished = catalog.key(entry['estado']) == 'concluido'
        total = fact['episodes'] if finished and fact['status']=='finished' and not fact['conflict'] else 0
        if mal and mal['Status']=='Finished Airing' and mal['Episodes']!='UNKNOWN' and float(mal['Episodes']) != total:
            total = 0
        season = fact['season'] if fact['season'] in ('winter','spring','summer','fall') else ''
        median = card['median']
        score = median if isinstance(median,(float,int)) and 1 <= median <= 10 else 0
        aliases = list(alternatives(title,card,mal))[:12]
        yield [entry['slug'],title,LABELS[kind],year,card['genres'],card['themes'],label,card['minutes'],
               total,'Finalizado' if finished else 'En emisión',season,aliases,score,card['motifs']]


def render(rows,as_of):
    # Static array inside a function so WebKit can defer parsing until the first visit.
    payload = ',\n'.join(json.dumps(r,ensure_ascii=False,separators=(',',':')) for r in rows)
    return """// Tools/ExploreIndex.py · JKAnime · anime-offline-database 2026-27 · Anime Dataset 2023 v5
// ODbL 1.0 / DbCL 1.0 · NekoIndex.LICENSE
;(()=>{
  function rows(){
    return [
""" + payload + """
    ].map(([slug,title,type,year,genres,themes,studio,minutes,total,status,season,aliases,score,motifs])=>({
      slug,source:'jk',title,type,year:String(year),genres,themes,studio,total,status,releaseSeason:season,aliases,motifs,
      runtime:minutes?minutes+' min':'',
      ...(score?{reception:{score,votes:0,label:'Anime Offline Database · julio 2026'}}:{})
    }))
  }
  globalThis.NekoExploreIndex=Object.freeze({asOf:'""" + as_of.isoformat() + """',rows})
})()
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory',type=Path)
    parser.add_argument('aod',type=Path)
    parser.add_argument('csv',type=Path)
    parser.add_argument('date',type=datetime.date.fromisoformat)
    parser.add_argument('--fetch',action='store_true',help='Request missing public listing pages only')
    parser.add_argument('--output',type=Path,default=ROOT/'Resources/explore-index.js')
    parser.add_argument('--evidence',type=Path,default=Path(__file__).with_name('ExploreEvidence.json'))
    args = parser.parse_args()
    if args.fetch:
        args.directory.mkdir(parents=True,exist_ok=True)
    details = checked_details(args.evidence,args.date)
    rows = list(project(args.directory,args.aod,args.csv,args.fetch,details,args.date))
    print(len(rows),collections.Counter(r[2] for r in rows))
    data = render(rows,args.date).encode()
    print(len(data),'bytes')
    if len(data) > 3_000_000 or len(rows) < 3000 or set(r[2] for r in rows) != set(LABELS.values()):
        raise ValueError('Check the size and coverage of the public projection')
    args.output.write_bytes(data)


if __name__ == '__main__':
    main()
