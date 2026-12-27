"""Build a dated, offline selection from public directory listings, without fetching any artwork or videos."""
from pathlib import Path
import collections,datetime,json,re,sqlite3,sys,unicodedata

ROOT=Path(__file__).resolve().parents[1]
def key(name):
    return ''.join(c for c in unicodedata.normalize('NFKD',name.lower()) if c.isalnum())

def items(root,kind,p):
    page=(root/(kind+str(p))).read_text()
    data=json.loads(re.search(r'var\s+animes\s*=\s*(\{[^\r\n]+\})',page)[1])
    assert data['current_page']==p
    for i,row in enumerate(data['data']):
        slug=row['slug']
        if not re.fullmatch('[a-z0-9][a-z0-9._-]{0,155}',slug):continue
        if row.get('url')!='https://jkanime.net/'+slug+'/':continue
        if row.get('image')!='https://cdn.jkdesa.com/assets/images/animes/image/'+slug+'.jpg':continue
        if row['estado']=='Por estrenar' or row.get('isAdult') or row.get('adult'):continue
        yield row,(p-1)*30+i+1

def select(root):
    db=sqlite3.connect((ROOT/'Resources/NekoIndex.sqlite').as_uri()+'?mode=ro',uri=True)
    seen=set()
    for kind,count,typ in [('animes',12,'TV'),('peliculas',6,'MOVIE')]:
        for p in range(1,count+1):
            for row,rank in items(root,kind,p):
                name=row['title'].strip()
                if row['type'].upper()!=typ or re.search(r'[<>@]|\b(?:2nd|3rd|[4-9]th|season [2-9]|part [2-9]|ii|iii|iv|final season|hentai|ecchi|xxx)\b',name,re.I):continue
                title=re.sub(r'\s*\(TV\)$','',name).strip()
                matches=db.execute('SELECT id,json FROM cards JOIN names USING(id) WHERE term=? AND kind=?',(key(title),typ)).fetchall()
                matches=[pair for pair in matches if key(json.loads(pair[1])['title'])==key(title)]
                if len(matches)!=1:continue
                ident,raw=matches[0]
                card=json.loads(raw)
                if ident in seen or not card['genres'] or not card['year'] or card['minutes']<(40 if typ=='MOVIE' else 12):continue
                seen.add(ident)
                yield [row['slug'],name,card['year'],card['genres'],card['themes'],next(iter(card['studios']),''),card['minutes'],typ=='MOVIE',rank]

if __name__=='__main__':
    root=Path(sys.argv[1])
    date=datetime.date.fromisoformat(sys.argv[2])
    rows=list(select(root))
    tally=collections.Counter(g for r in rows for g in r[3])
    print(len(rows),sum(r[-2] for r in rows),tally)
    assert len(tally)==14 and len(rows)>=120
    payload=',\n'.join('    '+json.dumps(r,ensure_ascii=False,separators=(',',':')) for r in rows)
    doc="""// Tools/starters.py · jkanime.net/directorio + NekoIndex.LICENSE
;(()=>{
  const entries=[
"""+payload+"""
  ]
  const items=entries.map(([slug,title,year,genres,themes,studio,minutes,movie,directoryRank])=>
    Object.freeze({source:'jk',slug,title,year:String(year),type:movie?'Película':'Serie',
      genres:Object.freeze(genres),themes:Object.freeze(themes),studio,runtime:minutes+' min',directoryRank}))
  globalThis.NekoStarters=Object.freeze({asOf:'"""+date.isoformat()+"""',rows:()=>items.slice()})
})()
"""
    (ROOT/'Resources/starters.js').write_text(doc)

