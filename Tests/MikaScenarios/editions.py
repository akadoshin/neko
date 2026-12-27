"""Coteja portada, metraje, tipo y recuento de episodios de cada edición sugerida."""
import json
from pathlib import Path
import re
import sqlite3
import sys
import unicodedata

here=Path(__file__).resolve().parent
assets=here.parents[1]/'Resources'

def normalize(value):
    return re.sub('[^a-z0-9]','',unicodedata.normalize('NFD',value.lower())).removesuffix('tv')

def audit(log):
    data=(assets/'plot-words.js').read_text().split('()=>',1)[-1]
    records={(normalize(title),str(year)):i for i,title,year,*_ in json.loads(data)}
    seen,confirmed,works,errors=set(),set(),set(),[]
    cards=0
    with sqlite3.connect((assets/'NekoIndex.sqlite').as_uri()+'?mode=ro&immutable=1',uri=True) as db:
        for row in map(json.loads,Path(log).read_text().splitlines()):
            name=row.get('id','')
            if not re.fullmatch(r'p[0-9]{3}',name):continue
            if name in seen:errors.append(name+'.repeated')
            seen.add(name)
            text=row['ui']['text']
            titles=row['titles']
            if not titles:
                if row['view'] or 'otra pista' not in row['body'].lower():errors.append(name+'.empty')
                continue
            confirmed.add(name)
            for index,card in enumerate(row['details']):
                cards+=1
                code=records.get((normalize(card['title']),str(card.get('year'))))
                details=db.execute('SELECT yr,kind,episodes,minutes FROM facts WHERE id=?',(code,)).fetchone()
                if not details:
                    errors.append(name+'.edition')
                    continue
                if index==0:works.add(code)
                year,kind,count,mins=details
                label=(str(mins)+' min' if mins<60 else str(mins//60)+' h'+(' '+str(mins%60)+' min' if mins%60 else '')) if mins else ''
                block=text.partition(card['title'])[2]
                if index+1<len(titles):block=block.partition(titles[index+1])[0]
                if label and label not in block:errors.append(name+'.duration')
                if str(year) not in block:errors.append(name+'.year')
                if kind=='MOVIE' and 'Película' not in block or kind=='TV' and 'Serie' not in block:errors.append(name+'.format')
                if count and kind=='TV' and not re.search(r'\b'+str(count)+r' episodio',block):errors.append(name+'.episodes')
                if not row['ui']['cards'][index]['loaded']:errors.append(name+'.image')
    expected=json.loads((here/'sets/pistas.json').read_text())
    if seen!={s['id'] for s in expected}:errors.append('coverage')
    if confirmed!={s['id'] for s in expected if s.get('first')}:errors.append('identifications')
    return dict(queries=len(seen),identified=len(confirmed),differentEditions=len(works),cards=cards,failed=errors)

if __name__=='__main__':
    result=audit(sys.argv[1])
    print(json.dumps(result,ensure_ascii=False))
    sys.exit(bool(result['failed']))
