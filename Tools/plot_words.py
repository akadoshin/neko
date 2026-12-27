"""Build lexical evidence or a temporary vectorization corpus from public listings."""
import argparse
import collections
from html import unescape
import json
from pathlib import Path
import re
import sqlite3
import sys
from starters import ROOT, key, items

def generate(root, corpus=None):
    db=sqlite3.connect((ROOT/'Resources/NekoIndex.sqlite').as_uri()+'?mode=ro',uri=True)
    table={}
    for folder,kind in [('animes','TV'),('peliculas','MOVIE')]:
        for page in sorted(int(p.name[len(folder):]) for p in root.glob(folder+'*') if p.name[len(folder):].isdigit()):
            for row,_ in items(root,folder,page):
                summary=unescape(re.sub('<[^>]*>', ' ', row.get('synopsis') or ''))
                if len(summary)<85 or row['type'].upper()!=kind or re.search(r'@|https?://|[0-9]{7,}',summary):continue
                name=key(re.sub(r'\s*\(TV\)$','',row['title'],flags=re.I))
                variants=db.execute("""SELECT c.id, json_extract(c.json,'$.title'), c.yr, f.primary_name
                    FROM names n JOIN cards c USING(id) JOIN facts f USING(id)
                    WHERE n.term=? AND c.kind=? AND c.yr>0 AND f.links>=2 AND (f.mal>0 OR f.ani>0)
                    ORDER BY f.links DESC,c.quality DESC""",(name,kind)).fetchall()
                primary=[v for v in variants if v[3]==name]
                if primary:variants=primary
                if len(variants)!=1:continue
                i,title,year,_=variants[0]
                words=set(key(w) for w in re.findall(r'[^\W\d_]{4,30}',summary))
                if i in table:continue
                table[i]=(title,year,'movie' if kind=='MOVIE' else 'series',row['slug'],words)
                if corpus is not None:
                    corpus[i]=' '.join(summary.split())
    db.close()
    counts=collections.Counter(w for *_,words in table.values() for w in words)
    return [[i,title,year,kind,slug,' '.join(sorted(w for w in words if len(w)>3 and counts[w]<=len(table)*.23))]
            for i,(title,year,kind,slug,words) in sorted(table.items())]
if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory',type=Path)
    parser.add_argument('--corpus',type=Path,help='Export only the temporary input for PlotVectors.swift')
    args=parser.parse_args()
    corpus={} if args.corpus else None
    records=generate(args.directory,corpus)
    assert records
    output=ROOT/'Resources/plot-words.js'
    if args.corpus:
        if records!=json.loads(output.read_text().split('=>',1)[1]):
            parser.error('The listing does not match the current release of plot-words.js')
        with sqlite3.connect((ROOT/'Resources/NekoIndex.sqlite').as_uri()+'?mode=ro',uri=True) as db:
            date=db.execute("SELECT value FROM meta WHERE name='date'").fetchone()[0]
        with args.corpus.open('x',encoding='utf-8') as stream:
            json.dump(dict(date=date,documents=[dict(id=i,text=corpus[i]) for i,*_ in records]),stream,ensure_ascii=False)
        print(len(records),'synopses for vectorization')
        sys.exit(0)
    payload=json.dumps(records,ensure_ascii=False,separators=(',',':'))
    output.write_text('// Tools/plot_words.py · jkanime.net/directorio + NekoIndex.LICENSE\n;globalThis.NekoPlotWords=()=>'+payload+'\n')
    print(len(records),'synopses',len(payload),'characters')

