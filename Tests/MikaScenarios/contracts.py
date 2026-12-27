"""Oráculos independientes del enrutador. Solo se envían textos y marcas de sesión a la app."""
import json
import unicodedata
import re
from collections import Counter

def fold(s):
    return ' '.join(''.join(c for c in unicodedata.normalize('NFD',s.lower()) if not unicodedata.combining(c)).split())

def key(s):
    return re.sub(r'\W+', ' ',fold(s)).strip()

def one_of(value):
    return value if isinstance(value,list) else [value]

def parse(paths):
    ids,words=set(),set()
    result=[]
    for file in paths:
        cases=json.loads(file.read_text())
        assert cases and not cases[0].get('follow'),file
        for spec in cases:
            extra=set(spec)-set('id topic q follow shot view route has not first min max plan values engine body source format'.split())
            assert not extra,(extra,spec)
            assert re.fullmatch('[a-zA-Z][a-zA-Z0-9_]{1,39}',spec['id']) and spec['id'] not in ids,spec
            assert spec['topic'] and key(spec['q']) and key(spec['q']) not in words,spec
            assert 'view' in spec and any(k in spec for k in ('has','body','first','values','plan','source','format','route')),spec
            for k in ['has','not','first','body']:
                for pattern in one_of(spec.get(k,[])):re.compile(pattern,re.I)
            words.add(key(spec['q']))
            ids.add(spec['id'])
        result.extend(cases)
    return result

def verify(spec,answer,compact):
    errors=[]
    def expect(condition,label):
        if not condition:errors.append(label)
    def matches(pattern,value):
        return bool(re.search(pattern,fold(value),re.I))
    expect(answer['question']==spec['q'],'text')
    for field in ('route','view','engine'):
        if field in spec:expect(answer[field] in one_of(spec[field]),field)
    expect(compact.get('width')==860 and compact.get('view')==answer['view'] and not compact.get('failed'),'compact')
    expect(answer['width']==1280 and answer['server']=='true' and answer['child'],'desktop')
    status=answer.get('routing',{}).get('status')
    # El rechazo solo es un caso válido de continuidad si todavía se puede
    # contrastar la respuesta con el título o las cifras previstos.
    exact=spec.get('first') or spec.get('values')
    expect(status=='ok' or (status=='declined' and exact and answer['engine']=='catalog'),'inference')
    expect(answer['ok'],'native')
    titles=answer['titles']
    ui=answer['ui']
    body=answer['body']
    expect(all(card['loaded'] for card in ui['cards']),'poster')
    expect(not titles or bool(answer['view']),'scene')
    expect(not re.search(r'\b(?:undefined|NaN|\[object Object\]|null)\b',ui['text']+body),'formatting')
    for k in ('has','not','body'):
        for pattern in one_of(spec.get(k,[])):
            text=body if k=='body' else body+' '+ui['text']
            expect(matches(pattern,text)!=(k=='not'),k+':'+pattern)
    if 'first' in spec:expect(titles and matches(spec['first'],titles[0]),'first')
    expect(len(titles)>=spec.get('min',0) and len(titles)<=spec.get('max',100),'size')
    for k,v in spec.get('plan',{}).items():
        got=answer['plan'].get(k)
        if isinstance(v,list):expect(isinstance(got,list) and set(got)==set(v),'plan.'+k)
        else:expect(got==v,'plan.'+k)
    if 'values' in spec:expect(answer['values']==spec['values'],'numbers')
    for card,n in zip(ui['cards'],answer['values']):
        if card.get('value'):expect(float(card['value'])==n,'metric')
    if 'format' in spec:expect(all(x.get('type')==spec['format'] for x in answer['details']),'format')
    if answer['route']=='ratings':
        scores=answer['scores']
        expect(len(titles)==len(scores) and all(0<v<=10 for v in scores),'scale')
        if answer['view'] in ('leaderboard','benchmark'):expect(scores==sorted(scores,reverse=True),'rank')
        if 'source' in spec:expect(answer.get('ratings',{}).get('source')==spec['source'],'source')
    if re.fullmatch(r'd\d{3}',spec['id']):
        import preferences
        errors.extend(preferences.check(spec,answer))
    return errors

def audit(cases,log):
    rows={t['id']:t for t in log if t.get('id')}
    small={t['compact']:t for t in log if 'compact' in t}
    failures={}
    for spec in cases:
        i=spec['id']
        errors=verify(spec,rows[i],small.get(i,{})) if i in rows else ['missing']
        if errors:failures[i]=errors
    return dict(failures=failures,topics=Counter(s['topic'] for s in cases),
                images=sum(a['cards'] for a in rows.values()),
                loaded=sum(c['loaded'] for a in rows.values() for c in a['ui']['cards']))
