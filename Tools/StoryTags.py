"""Extrae las etiquetas de trama públicas de la misma edición que NekoIndex.

Desde la raíz del proyecto, con el JSON descomprimido de anime-offline-database
de la distribución usada para preparar el índice:

    python3 -B Tools/StoryTags.py /ruta/a/aod.json Resources/story-tags.js

La huella corresponde a la distribución revisada. Al cambiar de edición hay que
volver a revisar los términos añadidos y reconstruir NekoIndex. No hay llamadas
de red ni acceso a perfiles. Se distribuye bajo ODbL 1.0 y DbCL 1.0.
"""
import argparse
from collections import Counter
from contextlib import closing
from hashlib import sha256
import json
from pathlib import Path
import re
import sqlite3
import sys

sys.dont_write_bytecode = True
import index as catalog

ROOT = Path(__file__).resolve().parents[1]
REVIEWED = '395be786fb2f98f1fca9e963911b9332110098a080e7e2569902bbc5641d1a41'
FORMATS = {'TV': 'series', 'ONA': 'series', 'MOVIE': 'movie'}
LIMIT = 24

# Además de la exclusión de adultos del índice compartido, descartamos
# material con marcadores explícitos. Los descriptores técnicos, de audiencia,
# de distribución, sexuales y de spoiler no se usan como pistas.
ADULT = re.compile(
    r"\b(?:adult only|adults only|hentai\w*|ecchi|eroge|xxx|porn\w*|nsfw|erotic\w*|"
    r"explicit\w*|loli(?:con)?|shota(?:con)?|smut|ahegao|irrumatio|masturbation|"
    r"sexual fantasies|bondage|femdom|fetish|nopan|netorare|ero guro)\b|18\+|\br-18", re.I)
# Los nombres propios y siglas de los títulos pueden coincidir con etiquetas
# temáticas. Las palabras ambiguas se descartan como pista, no como título.
EXPLICIT_TITLE = re.compile(
    r"\b(?:sex(?:ual\w*|y)?|naked|nud[ei]\w*|bra(?:ssiere)?|boobs?|incest|rape|"
    r"breasts?|lingerie|panties|oppai|prostitution|groping|aphrodisiac)\b", re.I)
SENSITIVE = re.compile(
    r"\b(?:\w*sex(?:ual\w*|y)?|adult\w*|mature|age[ -](?:gap|difference)|older (?:female|woman|man|men)|"
    r"teacher x student|student[ -]teacher|teacher[ -]student|teacher romance|"
    r"brother complex|sister complex|\w*incest|inseki|perverted|fan[ -]?service|naked|"
    r"chest|breasts?|boobs?|lingerie|pantsu|skirt flipping|skimpy|feet|swimsuit|"
    r"nudity|nude|brassiere|sextuplets|gothic lolita|pole dancing|vulgar|wardrobe malfunction|shower scene|furo scene|gainax bounce|zettai ryouiki|"
    r"rape|groping|aphrodisiac|abuse|master-slave|masochism|sadism|virginity|"
    r"voyeur\w*|scat|vore|prostitution|red-light|penis|tentacles?|pet play|eyeball licking|"
    r"succubus|omegaverse|harem|yaoi|yuri|gl|bl|shou?nen[ -]ai|shoujo[ -]ai|"
    r"girls'? love|boys'? love|teens'? love|bunny girls|french kiss|group love|"
    r"guro|gore|splatter|torture|mutilation|cannibalism|suicid\w*|everybody dies|happy ending)\b")
TECHNICAL = re.compile(
    r"\b(?:adapted into|based on|co-production|production|animation|cg|cgi|tv|pov|"
    r"award\w*|netflix|disney|official|version|original|discontinued|merchandising|"
    r"broadcast\w*|series|episod\w*|shorts|movie|independent anime|anime influenced|"
    r"anime bancho|anime mirai|anime tamago|anime no|animeism|animenotane|"
    r"filler\w*|recap|compilation|sequel|remake|censor\w*|uncensored|live-action|"
    r"advertisement|promotional|preview|footage|missing|improvement|to be split|"
    r"to be deleted|do not|available|art style|rotoscop\w*|chibi ed|exhibition|"
    r"crowdfunded|vertical|widescreen|product placement|anime projects|"
    r"novel|4-koma|manhwa|manhua|source material|variety|ghibli museum|"
    r"kodomo|seinen|josei|shou?nen|shoujo|primarily|predominantly|cast|"
    r"tropes|storytelling|plot continuity|plot twists|character driven|"
    r"narration|open-ended|misleading beginning|walls of text|non-linear narrative|"
    r"nft project|watercolour style|dialogue driven|development hell|tone changes|"
    r"classic collection|post-credits|animator ikusei|light anime|tate anime|moe anime|"
    r"game adaptation|improvised dialogue|anachronisms?|voice acting|remastered|"
    r"mixed media|character growth|fourth wall|slow-paced|fast-paced|in medias res|"
    r"achronological order|faceless background characters|chibi|aesthetic|theif|"
    r"grail in the garbage|twisted story|impending death|just as planned|"
    r"they are useless|are useless|mono no aware|label|medium awareness|"
    r"fictional language|unknown|otome|dating sims|isekai game|music video)\b")
GENERIC = frozenset(
    'manga|generic|animation|new|place|time|kids|asia|earth|present|past|japan|'
    'family friendly|fictional location|foreign|speculative fiction|meta|pov|'
    'ending|season|segments|commercial|commercials|stories|tales|narrative|'
    'avant garde|avant-garde|achromatic|shounen|chibi style|picture drama|'
    'special|short story collection|only on netflix|noitamina|chibi|'
    'black and white|no dialogue|real-world location|vignetted picture'.split('|'))
TAG = re.compile(r"[a-z0-9][a-z0-9 '&/-]{1,47}")


def keep(tag):
    return (TAG.fullmatch(tag) and tag == catalog.clean(tag) and tag not in GENERIC
            and catalog.safe(tag) and not ADULT.search(tag) and not SENSITIVE.search(tag)
            and not TECHNICAL.search(tag) and not re.search(r'\d{5,}|--|//', tag))


def project(source):
    data = source.read_bytes()
    if sha256(data).hexdigest() != REVIEWED:
        raise ValueError('La distribución es distinta de la revisada. Verifica su origen y vocabulario.')
    raw = json.loads(data)
    uri = (ROOT / 'Resources/NekoIndex.sqlite').as_uri() + '?mode=ro&immutable=1'
    with closing(sqlite3.connect(uri, uri=True)) as db:
        meta = dict(db.execute('SELECT name,value FROM meta'))
        edition = {i: (title, year, kind, links, mal or ani) for i, title, year, kind, links, mal, ani
                   in db.execute("""SELECT c.id,json_extract(c.json,'$.title'),c.yr,c.kind,
                                       f.links,f.mal,f.ani FROM cards c LEFT JOIN facts f USING(id)""")}
    if (raw['lastUpdate'] != meta['date'] or raw['license']['url'] != meta['license']
            or len(raw['data']) != int(meta['records'])):
        raise ValueError('NekoIndex y el catálogo no corresponden a la misma edición')

    records = []
    frequencies = Counter()
    last_year = int(meta['date'][:4])
    rid = 0
    for row in raw['data']:
        title = catalog.clean(row['title'])
        year, kind = row['animeSeason'].get('year') or 0, row['type']
        tags = set(row['tags'])
        # Reproducir exactamente la numeración de index.py antes de aplicar
        # los filtros específicos de esta proyección.
        if (not catalog.safe(title) or 'sex' in tags or any(catalog.EXCLUDE.search(t) for t in tags)
                or row['status'] == 'UPCOMING' or year > last_year or kind == 'UNKNOWN'):
            continue
        rid += 1
        if edition.get(rid, ())[:3] != (title, year, kind):
            raise ValueError(f'No coincide la identidad de la edición {rid}')
        links, known = edition[rid][3:]
        if (not known or links < 2 or kind not in FORMATS or not 1900 < year <= last_year
                or not 2 <= len(title) <= 100 or not catalog.key(title) or '\\' in title
                or re.search(r'\d{7,}', title) or ADULT.search(title) or EXPLICIT_TITLE.search(title)
                or any(ADULT.search(t) for t in tags)):
            continue
        # Mantener la etiqueta original y agrupar diferencias de puntuación.
        terms = {}
        for tag in sorted(tags):
            if keep(tag):
                terms.setdefault(catalog.key(tag), tag)
        if terms:
            records.append((rid, title, year, FORMATS[kind], terms))
            frequencies.update(terms.keys())
    if rid != len(edition):
        raise ValueError('Faltan ediciones en el catálogo')

    # Menor frecuencia documental equivale a mayor IDF. Desempate estable.
    result = []
    for i, title, year, kind, terms in records:
        ranked = sorted(terms, key=lambda key: (frequencies[key], key))
        result.append([i, title, year, kind, [terms[k] for k in ranked[:LIMIT]]])
    return meta['date'], result


def write(source, target):
    date, records = project(source)
    if not records:
        raise ValueError('Sin obras con evidencia suficiente')
    payload = json.dumps(records, ensure_ascii=False, separators=(',', ':'))
    payload = (payload.replace('<', r'\u003c').replace('>', r'\u003e')
               .replace('\u2028', r'\u2028').replace('\u2029', r'\u2029'))
    target.write_text(f'// anime-offline-database · {date} · ODbL 1.0 · DbCL 1.0 · NekoIndex.LICENSE · Tools/StoryTags.py\n'
                      f';globalThis.NekoStoryTags=()=>{payload}\n', encoding='utf-8')
    tags = Counter(tag for *_, terms in records for tag in terms)
    print(len(records), 'obras,', len(tags), 'etiquetas,', sum(tags.values()), 'relaciones,',
          target.stat().st_size, 'bytes')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('target', type=Path, nargs='?', default=ROOT / 'Resources/story-tags.js')
    opts = parser.parse_args()
    write(opts.source, opts.target)
