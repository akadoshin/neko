"""Índice de presencia de términos de sinopsis inglesas, sin frases ni posiciones."""
import argparse
from collections import Counter
from contextlib import closing
import csv
from hashlib import sha256
from html import unescape
import json
from pathlib import Path
import re
import sqlite3
import sys
from unicodedata import normalize

sys.dont_write_bytecode = True
import StoryTags as tags

ROOT = Path(__file__).resolve().parents[1]
REVIEWED = '60fbcd6772f0bdad1bad1824486a6a87d0df1e69a6323f8d9eca6c8bc7218115'
RATINGS = {'G - All Ages', 'PG - Children', 'PG-13 - Teens 13 or older',
           'R - 17+ (violence & profanity)'}
LEXICAL_RATINGS = RATINGS | {'R+ - Mild Nudity'}
STOP = frozenset("""
a about above across after again against all almost already also always am an and any anyone
anything are around as at away back be because become becomes been before being below between
both but by can cannot could did do does doing done down during each either else enough even
ever every everyone everything few finally first for former from further get gets give given
go goes going gone had has have having he her here hers herself him himself his how however
if in into is it its itself just last later like more most much must my myself never new no
nor not now of off often on once one only or other others our out over own perhaps quite rather
really same she should since so some someone something still such take takes taking than that
the their theirs them themselves then there these they this those through thus to too under
until up upon us very was we well were what when where whether which while who whom whose why
will with within without would yet you your yourself
anime animation anidb animenewsnetwork animenfo ann based broadcast collection compilation
description director episode episodes film franchise imdb licensors mal manga movie myanimelist
news official ova ovas ona production promotional released release rewrite season seasons sequel series
short source sources special studio summary synopsis trailer unknown version video website wikipedia
written www amp animes edited html nbsp rewrite rewrites subbed trailers unavailable
begins finds found gives know makes might named seems somehow soon story time year years
""".split())
CREDIT = re.compile(r"(?:\(|\[)\s*(?:source|from|written by|adapted from|modified from|credits?|note|synopsis)\b.*", re.I | re.S)
LINK = re.compile(r"(?:https?://|www\.)\S+|\S+@\S+|\b\S+\.(?:com|net|org|jp|tv)\b\S*", re.I)
NOISE = re.compile(r"<[^>]*>|\[[^\]]*\]|&(?:#x?[0-9a-f]+|[a-z]+);|\b(?:mal rewrite|written by mal)\b", re.I)
WORD = re.compile(r"(?<![a-z0-9])[a-z]{2,30}(?![a-z0-9])")
MISSING = re.compile(r"^\s*(?:no (?:description|synopsis|information)|unknown|not available)\b", re.I)
RESTRICTED = re.compile(
    r"\b(?:condoms?|prostitut\w*|sexiest|intercourse|brothels?|orgasm\w*|bdsm|"
    r"perverts?|obscene|boobies|busty|fetish\w*|nudes?|naked|molest\w*)\b")
OMIT = frozenset("""risque underwear sexes bathing playboy lust lustful seduce seducing
                    seductive thigh virgin lolita booby bikini underage""".split())


def vocabulary(summary):
    if not summary or MISSING.search(summary):
        return set()
    text = CREDIT.sub(' ', unescape(summary))
    text = NOISE.sub(' ', LINK.sub(' ', text))
    text = ''.join(c for c in normalize('NFKD', text.lower()) if not '\u0300' <= c <= '\u036f')
    if tags.ADULT.search(text) or tags.EXPLICIT_TITLE.search(text) or RESTRICTED.search(text):
        return set()
    text = tags.SENSITIVE.sub(' ', text)
    return {w for w in WORD.findall(text) if w not in STOP and w not in OMIT and not w.startswith('xxx')
            and not tags.SENSITIVE.search(w)
            and not tags.ADULT.search(w) and not tags.EXPLICIT_TITLE.search(w)}


def editions():
    # Las filas de StoryTags ya cumplieron los filtros del catálogo y de sus etiquetas.
    resource = (ROOT/'Resources/story-tags.js').read_text(encoding='utf-8')
    allowed = {i:(name,year,kind) for i,name,year,kind,_ in json.loads(resource.split('=>',1)[1])}
    uri = (ROOT/'Resources/NekoIndex.sqlite').as_uri() + '?mode=ro&immutable=1'
    with closing(sqlite3.connect(uri,uri=True)) as db:
        date = db.execute("SELECT value FROM meta WHERE name='date'").fetchone()[0]
        if '· '+date+' ·' not in resource.splitlines()[0]:
            raise ValueError('StoryTags y NekoIndex pertenecen a ediciones diferentes')
        rows = db.execute("""SELECT f.id,f.mal,f.yr,f.kind,json_extract(c.json,'$.title')
            FROM facts f JOIN cards c USING(id)
            WHERE f.mal>0 AND f.links>=2 AND f.yr>1900 AND f.status!='upcoming'""")
        result = {}
        for rid,mal,year,kind,title in rows:
            if rid not in allowed:
                continue
            if allowed[rid] != (title,year,tags.FORMATS.get(kind)):
                raise ValueError('No coincide la edición de StoryTags')
            key = (mal,year,kind)
            result[key] = rid if key not in result else None
    return date, result


def identity(row):
    if not re.fullmatch(r'[1-9][0-9]{0,6}', row['anime_id']):
        return None
    years = re.findall(r'\b(?:19|20)[0-9]{2}\b', row['Aired'].partition(' to ')[0])
    if len(years)!=1:
        return None
    season = re.search(r'\b(?:19|20)[0-9]{2}\b',row['Premiered'])
    if season and season.group()!=years[0]:
        return None
    return int(row['anime_id']), int(years[0]), row['Type'].upper()


def project(source):
    if sha256(source.read_bytes()).hexdigest()!=REVIEWED:
        raise ValueError('Se requiere la instantánea revisada de anime-dataset-2023.csv')
    date,lookup = editions()
    documents = {}
    baseline = set()
    with source.open('r',encoding='utf-8-sig',newline='') as stream:
        for row in csv.DictReader(stream):
            rid = lookup.get(identity(row))
            if not rid or row['Status'] not in ('Finished Airing','Currently Airing') or row['Rating'] not in LEXICAL_RATINGS:
                continue
            metadata = ' '.join(row[k] for k in ('Name','English name','Other name','Genres'))
            if tags.ADULT.search(metadata) or tags.EXPLICIT_TITLE.search(metadata):
                continue
            words = vocabulary(row['Synopsis'])
            if len(words)<4:
                continue
            if rid in documents:
                raise ValueError('Edición duplicada en la fuente')
            documents[rid] = words
            if row['Rating'] in RATINGS:
                baseline.add(rid)
    # Ampliar la cobertura sin cambiar el vocabulario seleccionado para la colección base.
    counts = Counter(w for rid in baseline for w in documents[rid])
    records = []
    for rid,words in sorted(documents.items()):
        selected = sorted((w for w in words if counts[w]<=len(baseline)*.12),key=lambda w:(counts[w],w))[:96]
        if len(selected)>=4:
            records.append([rid,' '.join(sorted(selected))])
    return date,records


def write(source,target):
    date,records = project(source)
    if not records:
        raise ValueError('No quedan documentos válidos')
    payload=json.dumps(records,ensure_ascii=True,separators=(',',':'))
    target.write_text(f'// anime-dataset-2023.csv · NekoIndex {date} · Tools/StoryTerms.md\n'
                      f';globalThis.NekoStoryTerms=()=>{payload}\n',encoding='utf-8')
    counts=Counter(w for _,bag in records for w in bag.split())
    print(len(records),'obras,',len(counts),'términos,',sum(counts.values()),'relaciones,',
          target.stat().st_size,'bytes')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source',type=Path)
    parser.add_argument('target',type=Path,nargs='?',default=ROOT/'Resources/story-terms.js')
    args=parser.parse_args()
    write(args.source,args.target)
