"""Produce una proyección de solo lectura sin consultar perfiles ni servicios externos."""
from collections import defaultdict
from contextlib import closing
from hashlib import sha256
import json
from pathlib import Path
import re
import sqlite3
import struct
import sys

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
RES = ROOT / 'Resources'
DEST = ROOT / 'dist' / 'catalog'
sys.path.insert(0, str(ROOT / 'Tools'))
import ExploreIndex as explore
from index import key


def pack(data):
    return json.dumps(data, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode()


def directory():
    script = (RES / 'explore-index.js').read_text()
    rows = [json.loads(line.rstrip(',')) for line in script.splitlines() if line.startswith('["')]
    if not 0 < len(rows) <= 8000 or len({r[0] for r in rows}) != len(rows):
        raise ValueError('Directorio incompleto o duplicado')
    for row in rows:
        if len(row) != 14 or row[2] not in explore.LABELS.values() or not 1900 <= row[3] <= 2100:
            raise ValueError('Edición sin formato o año')
        if not re.fullmatch(r'[a-z0-9][a-z0-9._-]{0,155}', row[0]) or not explore.safe(row[1]):
            raise ValueError('Referencia inválida')
    return rows, re.search(r"asOf:'([0-9-]+)'", script)[1]


def editions(rows):
    # Nunca se exportan los campos de la base ni la tabla de vectores.
    uri = (RES / 'NekoIndex.sqlite').as_uri() + '?mode=ro&immutable=1'
    names = defaultdict(set)
    cards = {}
    with closing(sqlite3.connect(uri, uri=True)) as db:
        date, = db.execute("SELECT value FROM meta WHERE name='date'").fetchone()
        for rid, raw in db.execute('SELECT cards.id,json FROM cards JOIN facts USING(id) WHERE NOT conflict'):
            card = json.loads(raw)
            kind = explore.LABELS.get(card['type'])
            if kind:
                for title in [card['title'], *card['aliases']]:
                    names[(key(title), kind, card['year'])].add(rid)
                cards[rid] = card
    unique = []
    for row in rows:
        ids = [names.get((key(name), row[2], row[3]), set()) for name in [row[1], *row[11]]]
        votes = set.union(*(group for group in ids if len(group) == 1), set())
        unique.append(next(iter(votes)) if len(votes) == 1 else None)
    aliases = []
    for row, rid in zip(rows, unique):
        seen = set(map(key, [row[1], *row[11]]))
        extra = []
        if rid and len(row[11]) >= 12:
            for name in explore.alternatives(row[1], cards[rid], None):
                identifier = key(name)
                if (len(identifier) < 4 or identifier in seen or len(name.encode()) > 480
                        or names.get((identifier, row[2], row[3])) != {rid}
                        or re.search(r'[<>@\\]|\b\d{7,}', name)):
                    continue
                seen.add(identifier)
                extra.append(name)
                if len(extra) == 5:
                    break
        aliases.append(extra)
    return date.replace('-', ''), unique, aliases


def normalize(matrix):
    norms = np.linalg.norm(matrix, axis=1, keepdims=True)
    return np.divide(matrix, norms, out=np.zeros_like(matrix), where=norms > 0)


def semantic(date, ids):
    raw = (RES / 'NekoMulti.bin').read_bytes()
    magic, release, width, words, count = struct.unpack_from('<8sIIII', raw)
    if (magic, release, width) != (b'NEKOMUL1', int(date), 256) or not 1 <= count <= 100000:
        raise ValueError('El modelo y la base deben corresponder a la misma edición')
    start = 24
    for _ in range(words):
        start += 9 + raw[start] + width
    dtype = [('id','<u4'), ('scale','<f4'), ('vec','i1',width)]
    if start + np.dtype(dtype).itemsize * count != len(raw):
        raise ValueError('Archivo vectorial incompleto')
    vectors = np.frombuffer(raw, dtype=dtype, offset=start, count=count)
    if not np.all(np.isfinite(vectors['scale']) & (vectors['scale'] > 0)):
        raise ValueError('Escala no válida')
    lookup = {int(r['id']):r['vec'] for r in vectors}
    # El factor de escala por fila se cancela al normalizar. Centrar reduce los
    # vecinos universales, obras que puntúan alto por vocabulario muy frecuente.
    available = np.array([rid in lookup for rid in ids])
    matrix = np.zeros((len(ids), width), dtype=np.float32)
    for i, rid in enumerate(ids):
        if rid in lookup:
            matrix[i] = lookup[rid]
    matrix = normalize(matrix)
    if not available.any():
        raise ValueError('No se pudo enlazar ninguna edición con el modelo')
    matrix[available] -= matrix[available].mean(axis=0)
    return normalize(matrix), available


def signatures(rows):
    vocabulary = sorted({tag for r in rows for i in (4,5,13) for tag in r[i]})
    keys = {tag:idx for idx, tag in enumerate(vocabulary)}
    values = np.zeros((len(rows), len(keys)), dtype=np.float32)
    for i, row in enumerate(rows):
        for field, strength in [(4,1), (5,1.15), (13,1.4)]:
            for tag in row[field]:
                values[i,keys[tag]] = strength
    values *= np.sqrt(np.log((len(rows) + 1) / (1 + np.count_nonzero(values, axis=0))))
    return normalize(values)


def graph(rows, ids, extra, matrix, exists):
    labels = signatures(rows)
    quality = np.array([min(1, max(0, (row[12]-6) / 3)) if row[12] else 0 for row in rows], dtype=np.float32)
    # No repetir temporadas o spin-offs de la misma serie en cada grupo.
    slugs = {row[0] for row in rows}
    def family(slug):
        parts = slug.split('-')
        for size in range(1, len(parts)):
            prefix = '-'.join(parts[:size])
            if len(prefix) >= 5 and prefix in slugs:
                return prefix
        return re.sub(r'(?:-\d+(?:nd|rd|st|th)?(?:-|$)|-season-).*$', '', slug)[:16]
    families = [family(row[0]) for row in rows]
    followups = np.array([r[0] != group and (group in slugs or re.search(
        r'-(?:season|movie|\d+(?:nd|rd|st|th)|part|final)(?:-|$)',r[0])) is not None
        for r,group in zip(rows, families)], dtype=np.float32)
    output = []
    for start in range(0, len(rows), 256):
        batch = slice(start, start+256)
        features = labels[batch] @ labels.T
        words = matrix[batch] @ matrix.T
        similar = np.where(exists[batch,None] & exists[None,:],
                            0.53 * features + 0.47 * words, 0.62 * features)
        scores = np.round(similar + 0.09 * quality - 0.08 * followups, 5)
        order = np.argsort(-scores, axis=1, kind='stable')
        for n, candidates in enumerate(order):
            i = start+n
            links, model = [], 0
            seen = {families[i]}
            for k in candidates:
                if scores[n,k] < .26:
                    break
                if (similar[n,k] < .25 or families[k] in seen or
                        ids[i] is not None and ids[k] == ids[i]):
                    continue
                seen.add(families[k])
                links.append(int(k))
                model += int(exists[i] and exists[k])
                if len(links) == 8:
                    break
            output.append([rows[i][0], rows[i][3], extra[i], links, model])
    return output


def main():
    catalog, as_of = directory()
    date, identifiers, aliases = editions(catalog)
    matrix, exists = semantic(date, identifiers)
    rows = graph(catalog, identifiers, aliases, matrix, exists)
    payload = dict(version=1, source=date, directory=as_of, rows=rows)
    build = sha256(pack(payload)).hexdigest()[:16]
    body = pack({**payload, 'build':build})
    if len(body) > 1048576:
        raise ValueError('Proyección demasiado grande para la aplicación')
    manifest = dict(version=1, source=date, directory=as_of, build=build,
                    editions=len(rows), aliases=sum(map(len,aliases)), vectors=int(exists.sum()),
                    links=sum(len(r[3]) for r in rows), semanticLinks=sum(r[4] for r in rows),
                    model='Model2Vec / potion-multilingual-128M',
                    affinities='/v1/catalog/affinities', licenses='/v1/catalog/licenses',
                    bytes=len(body), sha256=sha256(body).hexdigest())
    credit = ('Neko · Afinidades y nombres alternativos de búsqueda. ODbL 1.0 / DbCL 1.0.\n'
              'Fuentes y proceso de enlace por edición: https://github.com/akadoshin/neko/blob/main/Deploy/catalog-build.py\n'
              'Identificadores del directorio de JKAnime. Se aplican las condiciones de las fuentes originales.\n\n')
    licenses = credit + '\n\n'.join((RES / f'{s}.LICENSE').read_text() for s in ('NekoIndex','NekoMulti'))
    DEST.mkdir(exist_ok=True, parents=True)
    for filename, data in [('licenses.txt',licenses.encode()), ('affinities.json',body), ('catalog.json',pack(manifest))]:
        tmp = DEST / (filename+'.new')
        tmp.write_bytes(data)
        tmp.replace(DEST / filename)
    print(pack(manifest).decode())


if __name__ == '__main__':
    main()
