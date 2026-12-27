"""Proyección de recuentos públicos de Anime Dataset 2023 para desempatar obras."""
import argparse
import csv
from hashlib import sha256
from html import unescape
import json
from pathlib import Path
import re
import sys

sys.dont_write_bytecode = True
import StoryTerms as source


def project(path):
    if sha256(path.read_bytes()).hexdigest()!=source.REVIEWED:
        raise ValueError('Se requiere la misma instantánea revisada que StoryTerms')
    date, lookup = source.editions()
    eligible = {rid for rid,_ in source.project(path)[1]}
    counts = {}
    with path.open('r',encoding='utf-8-sig',newline='') as stream:
        for row in csv.DictReader(stream):
            rid = lookup.get(source.identity(row))
            if not rid or row['Status'] not in ('Finished Airing','Currently Airing') or row['Rating'] not in source.LEXICAL_RATINGS:
                continue
            # Las ediciones adicionales requieren una sinopsis aprobada por StoryTerms.
            if row['Rating'] not in source.RATINGS and rid not in eligible:
                continue
            metadata = ' '.join(row[k] for k in ('Name','English name','Other name','Genres'))
            if source.tags.ADULT.search(metadata) or source.tags.EXPLICIT_TITLE.search(metadata):
                continue
            # Las descripciones presentes también se filtran en la colección base.
            text = source.CREDIT.sub(' ',unescape(row.get('Synopsis') or ''))
            text = source.NOISE.sub(' ',source.LINK.sub(' ',text))
            if source.tags.ADULT.search(text) or source.tags.EXPLICIT_TITLE.search(text) or source.RESTRICTED.search(text):
                continue
            if not re.fullmatch(r'[1-9][0-9]{0,8}',row['Members']):
                continue
            if rid in counts:
                raise ValueError('Edición duplicada en la fuente')
            counts[rid] = int(row['Members'])
    return date,sorted(counts.items())


def write(path,target):
    date,records=project(path)
    if not records:
        raise ValueError('Sin recuentos verificables')
    data=json.dumps(records,separators=(',',':'))
    target.write_text(f'// Anime Dataset 2023 · dbdmobile · NekoIndex {date} · ODbL 1.0 · DbCL 1.0 · NekoIndex.LICENSE\n'
                      f';globalThis.NekoStoryPrior=()=>{data}\n',encoding='utf-8')
    print(len(records),'ediciones,',target.stat().st_size,'bytes')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source',type=Path)
    parser.add_argument('target',type=Path,nargs='?',default=source.ROOT/'Resources/story-prior.js')
    args=parser.parse_args()
    write(args.source,args.target)
