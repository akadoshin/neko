"""Verifica lo que vio el usuario en cada panel de valoración de critica.json.

python3 -B Tests/MikaScenarios/scores.py ../recorrido/critica/report.jsonl
Se pueden pasar varios report.jsonl disjuntos si se dividió el conjunto.
--partial permite comprobar una ejecución en curso. No consulta proveedores.
"""
from collections import Counter
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
import argparse
import json
import re
import sys
import unicodedata

LABELS = dict(ani='AniList', mal='MyAnimeList', imdb='IMDb', jk='JKAnime', tio='TioAnime')
CODES = {label: key for key, label in LABELS.items()}
SCOPE = {
    19:'mal', 20:'ani', 21:'imdb', 22:'ani', 23:'mal', 24:'imdb', 25:'mal', 26:'ani',
    27:'ani', 28:'mal', 33:'mal', 38:'ani', 39:'mal', 45:'mal', 46:'mal', 47:'mal', 48:'ani'
}
EDITIONS = {
    **dict.fromkeys((19,20,21,50),'Death Note'), **dict.fromkeys((22,23,24,49),'Naruto'),
    **dict.fromkeys((25,26),'Haikyuu!!'), **dict.fromkeys((27,28),'Sousou no Frieren')
}
GENRES = {34:'fantasia', 35:'accion', 36:'deportes', 37:'romance', 43:'comedia',
          46:'aventura', 47:'aventura', 48:'aventura'}
MOVIES = {8,18,34,37,44,47,48}
VALUE = re.compile(r'\d{1,2}(?:[.,]\d{1,2})?')


def key(s):
    return re.sub('[^a-z0-9]', '', unicodedata.normalize('NFD', s.lower()))


def points(n):
    return Decimal(str(n).replace(',', '.')).quantize(Decimal('.01'), rounding=ROUND_HALF_UP)


def headers(lines, titles):
    # Separación por título completo para que una misma cifra en otra ficha
    # no pueda validar una tarjeta equivocada.
    starts = []
    i = 0
    for title in titles:
        i = lines.index(title, i)
        starts.append(i)
        i += 1
    return [lines[a:b] for a,b in zip(starts, starts[1:]+[len(lines)])]


def source_marks(block, basis, detailed, check):
    summary = next((i for i,x in enumerate(block) if re.fullmatch(r'(\d+ de )?\d+ fuentes?',x)),None)
    if summary is None:
        check(False,'missingDisclosure')
        return {}
    amount = list(map(int,re.findall(r'\d+',block[summary])))
    check(amount[0] == len(basis),'countUsed')
    rows = {}
    for i in range(summary + 1,len(block)):
        if block[i] not in CODES:
            continue
        code = CODES[block[i]]
        check(code not in rows,'duplicateChannel')
        note = ''
        for line in block[i+1:]:
            if line in CODES:
                break
            if VALUE.fullmatch(line):
                rows[code] = (points(line),note)
                break
            note += line
    if detailed:
        check(len(rows) == amount[-1],'missingSourceBreakdown')
        for channel,(score,note) in rows.items():
            excluded = 'Solo referencia' in note or 'Fuera del cálculo' in note
            check(excluded == (channel not in basis),'usedScope.'+channel)
    else:
        check(set(rows).issubset(basis),'previewHasExcludedChannel')
    return rows


def check_reference(ref, basis, score, marks, check, stats):
    raw = ref['sources']
    selected = {s['key'] for s in raw if s['used']}
    check(selected == set(basis),'storedBasis')
    check(score == points(ref['score']),'storedScore')
    check(len(set(s['key'] for s in raw)) == len(raw),'duplicateSource')
    for s in raw:
        k = s['key']
        if s['used'] or k in marks:
            check(k in marks and points(s['value']) == marks[k][0],'sourceValue.'+k)
        if s.get('reference') and s['used']:
            check(k == 'imdb' and basis == ['imdb'],'scopeLeak')
        if k=='jk' and not s['votes'] and 'mal' in marks and points(s['value']) == marks['mal'][0]:
            check(not s['used'],'duplicateJK')
        if k=='ani' and (m:=re.fullmatch(r'(\d+)\s*/\s*100',s.get('detail',''))):
            check(Decimal(m[1])/10 == points(s['value']),'aniScale')
    stats['referenceRows'] += 1


def reviews(block,ref,check,stats):
    for field,provider in [('reviewSample','MyAnimeList'),('panel','AniList')]:
        panel=ref.get(field)
        if not panel or (field=='panel' and panel['count']<3):
            continue
        tag = f"{panel['count']} reseña" + ('s' if panel['count']>1 else '') + ' de ' + provider
        if tag not in block:
            check(False,'missingReviewPanel.'+provider)
            continue
        i=block.index(tag)
        check(points(block[i+1].split()[1].split('/')[0])==points(panel['median']),'median.'+provider)
        if panel['count']>1:
            check(points(block[i+2].split()[-1])==points(panel['spread']),'spread.'+provider)
        for topic in panel.get('topics',[])[:3]:
            check(topic['name'] in block and block[block.index(topic['name'])+1]==str(topic['count'])
                  and topic['count']<=panel['count'],'reviewTopic')
        stats['samplePanels']+=1


def inspect(row, n, stats, errors, notes):
    def check(ok,label):
        if not ok:errors.append(row['id']+'.'+label)
    r = row.get('ratings')
    if n > 50:
        check(not r and not row.get('scores'),'unavailableHasScore')
        stats['withoutRatings']+=1
        return
    if not r or not row.get('scores'):
        check(False,'noScoredPanel')
        return
    detail = n<=28
    ref = r.get('reference')
    b = r['basis']
    lines = [line.strip() for line in row['ui']['text'].splitlines() if line.strip()]
    body = row['body']
    titles, values = list(row['titles']),list(map(points,row['scores']))
    label = LABELS[b[0]] if len(b)==1 else 'Nota Neko'
    check(lines[0]==r['source']==label,'header')
    check(bool(b) and len(b)==len(set(b)),'ambiguousBasis')
    if n in SCOPE:
        check(b==[SCOPE[n]],'requestedProvider')
    if n in EDITIONS:
        check(ref and key(ref['title'])==key(EDITIONS[n]),'requestedEdition')
    if n in (49,50):
        pivot = points(ref['score'])
        check(all(v>pivot for v in values),'nonPositiveLead')
        titles.insert(0,ref['title'])
        values.insert(0,pivot)
    blocks = headers(lines,titles)
    for i,(title,score,block) in enumerate(zip(titles, values, blocks)):
        j = block.index('/10')
        check(points(block[j-1])==score,'displayedScore')
        marks = source_marks(block,b,detail,check)
        stats['scoreRows']+=1
        if i==0 and ref:
            check(title==ref['title'],'referenceTitle')
            check_reference(ref,b,score,marks,check,stats)
            if r['mode']=='reviews':
                reviews(block,ref,check,stats)
        if set(b).issubset(marks):
            selected = [marks[channel][0] for channel in b]
            projected = points(sum(selected)/len(selected))
            check(projected==score,'recomputed.'+str(i))
            stats['recomputed']+=1
            stats['usedValues']+=len(b)
        elif len(b)>3 and len(marks)==3 and not detail:
            notes.append(row['id']+'.previewLimited')
        else:check(False,'basisNotVisible')
        if n in (49,50) and i:
            check(any(s.startswith('+') and points(s[1:])==score-pivot for s in block),'delta')
            stats['deltas']+=1
    if n<=28:
        check(row['titles']==[ref['title']],'scoreTitle')
        check(any(points(x)==values[0] for x in re.findall(r'(\d+(?:[.,]\d+)?)/10',body)),'scoreProse')
    if 29<=n<=33:
        check(len(values)==2 and values[0]>=values[1],'duelOrder')
        delta=values[0]-values[1]
        if delta:
            m=re.search(r'por (\d+(?:[.,]\d+)?) puntos?',body)
            check(titles[0] in body and m and points(m[1])==delta,'duelGap')
        else:check('empate' in body.lower(),'tie')
        stats['duels']+=1
    if 34<=n<=48:
        if r.get('missingLeader'):
            check('no pude vincular' in body.lower(),'missingLeaderNotice')
            notes.append(row['id']+'.missingLeader')
        check(titles[0] in body and values[0] in [points(x) for x in re.findall(r'(\d+(?:[.,]\d+)?)/10',body)],'shownLeader')
    if n in GENRES:
        check(all(GENRES[n] in {key(g) for g in d['genres']} for d in row['details']),'genre')
    if n in (40,41):
        profile = {key(x) for x in r['profileGenres']}
        check(r['byGenre'] and profile and all(profile.intersection(key(g) for g in d['genres']) for d in row['details']),'profileGenre')
        if n==41 and not any(g in key(body) for g in profile):
            notes.append(row['id']+'.genreOnlyOnCards')
        visible = {g: max((v for v,d in zip(values,row['details']) if g in {key(x) for x in d['genres']}),default=None) for g in profile}
        reported = {key(g):points(x) for x,g in re.findall(r'(\d+(?:[.,]\d+)?) en ([\wáéíóúñ]+)',body)}
        if reported:
            # Puede haber máximos por género sin ficha enlazada en Neko.
            for genre,highest in visible.items():
                if highest is not None:
                    check(genre in reported and reported[genre]>=highest,'genreBelowVisible')
            check(set(reported).issubset(profile),'unexpectedGenre')
            if not r['missingLeader']:
                check(max(reported.values())==values[0],'overallByGenre')
            stats['genrePeaks']+=len(reported)
    if n==42:check(row['plan'].get('unseen') is True,'historyFilter')
    expected = 'movie' if n in MOVIES else 'series'
    check(row['plan']['format']==expected,'format')
    check(all((key(d.get('type','')) in {'movie','pelicula'})==(expected=='movie') for d in row['details']),'cardFormat')


def audit(paths, partial=False):
    stats,errors,notes,seen = Counter(),[],[],set()
    for path in paths:
        for raw in Path(path).read_text(encoding='utf-8').splitlines():
            row=json.loads(raw)
            name=row.get('id','')
            if not re.fullmatch('v[0-9]{3}',name):continue
            if name in seen:errors.append(name+'.duplicate')
            seen.add(name)
            try:inspect(row,int(name[1:]),stats,errors,notes)
            except (ValueError,KeyError,IndexError,TypeError,ArithmeticError) as e:
                errors.append(name+'.parse.'+type(e).__name__)
    if not partial:
        errors.extend(f'v{n:03}.missing' for n in range(1,55) if f'v{n:03}' not in seen)
    if not seen:errors.append('empty')
    return dict(questions=len(seen),checks=stats,failed=errors,notes=notes)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('paths',nargs='+',type=Path)
    parser.add_argument('--partial',action='store_true')
    result=audit(**vars(parser.parse_args()))
    print(json.dumps(result,ensure_ascii=False))
    sys.exit(bool(result['failed']))
