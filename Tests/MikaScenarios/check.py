"""Recorrido de Mika con WebKit, Apple Intelligence y el catálogo de producción."""
import argparse
from collections import Counter
from statistics import median
import json
import os
from pathlib import Path
from hashlib import sha256
import platform
import plistlib
import shutil
import subprocess
import sqlite3
import sys
import tempfile
import threading
import unicodedata
import uuid

root=Path(__file__).resolve().parent
project=root.parents[1]
os.umask(0o077)
suite_turns={'all':45,'quick':10,'visual':18,'scores':44,'facts':30,'router':18,'identify':22,'recall':12}


def routing_summary(turns):
    decisions=[r.get('routing',{}) for r in turns]
    successes=[r for r in decisions if r.get('status')=='ok']
    declined=[r for r in decisions if r.get('status')=='declined']
    timings=[r['ms'] for r in successes if isinstance(r.get('ms'),(int,float))]
    ids=[r['id'] for r in successes if r.get('id')]
    return dict(
        enabled=sum(r.get('assistantEnabled') is True for r in turns),
        available=sum(r.get('assistantEnabled') is True and r['localStatus']=='available' for r in turns),
        status=Counter(r.get('status','missing') for r in decisions),
        intent=Counter(r.get('intent','missing') for r in successes),
        model=Counter(r.get('model','missing') for r in successes),
        used=Counter(r.get('used','missing') for r in successes),
        reasoning=Counter(r.get('reasoning','missing') for r in successes),
        unique=len(set(ids)),declined=len(declined),attempts=len({r['id'] for r in successes+declined if r.get('id')}),
        withoutLearning=sum(r.get('learningEnabled') is False and r['routing'].get('status')=='ok' for r in turns),
        latency_ms=dict(median=median(timings),min=min(timings),max=max(timings)) if timings else {},
        failures=[r['id'] for r in turns if r.get('routing',{}).get('status') not in ('ok','disabled','unavailable','declined')])


def prepare_profile(path,suite):
    # Los perfiles son de prueba. Cada título y sus atributos vienen de la aplicación.
    raw=(project/'Resources/starters.js').read_text().split('const entries=',1)[1]
    rows=json.JSONDecoder().raw_decode(raw.lstrip())[0]
    titles={slug:dict(slug=slug,title=title,year=str(year),studio=studio,themes=themes,genres=genres,
                      type='Película' if movie else 'Serie',runtime=str(m)+' min',source='jk')
            for slug,title,year,genres,themes,studio,m,movie,rank in rows}
    if suite in ('scores','facts'):
        viewed=[dict(titles['sousou-no-frieren'],number='1',seconds=840,duration=1420)] if suite=='scores' else []
        state=dict(onboardingDone=True,genres=['Acción','Fantasía','Aventura'],avoidGenres=[],
                   preferredFormat='series',likes=[],dislikes=[],history=viewed,saved=[],ratingsOnline=True)
        path.write_text(json.dumps(state,ensure_ascii=False))
        return
    state=dict(onboardingDone=True,genres=['Romance','Deportes'],avoidGenres=['Terror'],
               preferredFormat='series',likes=[titles['ao-no-hako']],dislikes=[titles['blue-lock']],
               history=[dict(titles['naruto'],number='4',seconds=326,duration=1380,next='5'),
                        dict(titles['horimiya'],number='2',seconds=457,duration=1380,next='3')],
               saved=[titles[s] for s in ['haikyuu','sousou-no-frieren','naruto']])
    path.write_text(json.dumps(state,ensure_ascii=False))


def validate_facts(database,turns):
    # La referencia viene de SQLite y se ordena aquí, sin invocar la consulta
    # del servidor ni extraer números del texto presentado al usuario.
    ranking={
        'longest':('episodes','jp','series'),
        'repeatLongest':('episodes','jp','series'),
        'world':('episodes','all','series'),
        'moreThanNaruto':('episodes','jp','series'),
        'fantasy':('episodes','jp','series'),
        'oldest':('yr','jp','series'),
        'longMovie':('minutes','jp','movie'),
        'timeMeaning':('episodes * minutes','jp','series')}
    tested=[]
    failures=[]
    db=sqlite3.connect(database.resolve().as_uri()+'?immutable=1&mode=ro',uri=True)
    matched=0
    try:
        stamp=db.execute("SELECT value FROM meta WHERE name='date'").fetchone()[0]
        found={t['id']:t for t in turns}
        for turn in turns:
            if not turn.get('facts'):continue
            titles=turn['titles']
            rows=turn.get('factsData',[])
            if len(titles)!=len(rows):failures.append(turn['id']+'.missingData')
            for i,(title,row) in enumerate(zip(titles,rows)):
                candidates=db.execute("""
                    SELECT c.json FROM facts f JOIN cards c USING(id)
                    WHERE f.yr=? AND f.minutes=? AND f.episodes=? AND f.status=? AND f.multi=?
                    """,tuple(row.get(k) for k in ('year','minutes','episodes','status','multiSegment')))
                editions=[json.loads(doc) for doc, in candidates]
                editions=[doc for doc in editions if doc['title']==title]
                if turn['id']=='frierenStudio':
                    studio=(row.get('studio') or '').casefold()
                    editions=[doc for doc in editions if studio in (s.casefold() for s in doc.get('studios',[]))]
                if editions:
                    matched+=1
                else:failures.append(f"{turn['id']}.row{i}.metadata")
        series="(kind='TV' OR (kind='ONA' AND episodes>1))"
        for key,(metric,origin,kind) in ranking.items():
            if key not in found:
                failures.append(key+'.missing')
                continue
            fields=found[key].get('facts',{})
            eligibility=["links>=2","(ani>0 OR mal>0)","poster<>''",
                         series if kind=='series' else "kind='MOVIE'",metric+">0"]
            if origin=='jp':eligibility.append("origin='jp'")
            if key=='moreThanNaruto':eligibility.append("episodes>220")
            if key=='fantasy':eligibility.append("instr(genres,'|fantasia|')>0")
            data=db.execute('SELECT '+metric+' FROM facts WHERE '+' AND '.join(eligibility))
            values=sorted((v for v, in data),reverse=key!='oldest')
            actual=found[key].get('values',[])
            same=bool(actual) and values[:len(actual)]==actual
            coverage=len(values)==fields.get('checked')
            dated=stamp==fields.get('date')
            if not same:failures.append(key+'.indexValues')
            if not coverage:failures.append(key+'.indexCoverage')
            if not dated:failures.append(key+'.indexDate')
            tested.append(dict(id=key,checked=len(values),sample=values[:len(actual)],
                               valuesMatch=same,countMatch=coverage,dateMatch=dated))
    finally:
        db.close()
    cards=[c for row in turns for c in row.get('factsUI',{}).get('cards',[])]
    panel=[row for row in turns if row.get('facts')]
    return dict(metrics=Counter(r['facts']['metric'] for r in panel),
                views=Counter(r.get('view','') for r in panel),
                pace=found.get('twoADay',{}).get('pace',{}),
                modes=Counter(r['facts']['mode'] for r in panel),cards=len(cards),
                references=sum(c['kind']=='index' for c in cards),
                catalog=sum(c['kind']=='local' for c in cards),
                images=sum(c.get('poster',False) for c in cards),
                decoded_after_scroll=sum(c.get('loaded',False) for c in cards),
                indexDate=stamp,indexChecks=tested,metadataMatches=matched,failed=failures)


def validate_identification(database,turns,suite='identify'):
    # Estos identificadores de edición sirven solo para puntuar el recorrido
    # terminado. La app recibe únicamente los textos de las preguntas.
    brothers=(121,5114)
    expected={
        'iBrothers':brothers,'iNotebook':(1535,),'iComet':(32281,),'iPirate':(21,),
        'iWalls':(16498,),'iTypo':brothers,'iEnglish':(30276,),'iBath':(199,),
        'iNinja':(20,),'iVolley':(20583,),'iSpy':(50265,),'iDetective':(235,),
        'iElf':(52991,),'iBox':(38000,),'iForest':(523,),'iClue':brothers,'iYear':(121,)}
    controls=('iVague','iSecond','iLiteral','iSimilar','iTaste')
    if suite=='recall':
        expected={'cHint':(20583,),'cMicrowave':(9253,),'cCharacter':brothers,'cHero':(31964,),
                  'cYear':(5114,),'cOffline':brothers,'cOfflineYear':(121,)}
        controls=('cVague','cInvented','cRecord','cLead','cImpossible')
    def key(value):
        return ''.join(c for c in unicodedata.normalize('NFKD',str(value or '').casefold()) if c.isalnum())
    records={}
    db=sqlite3.connect(database.resolve().as_uri()+'?immutable=1&mode=ro',uri=True)
    try:
        identifiers=set(i for ids in expected.values() for i in ids)
        if suite=='recall':identifiers.add(2406)
        for mal in sorted(identifiers):
            raw,year,episodes,kind,local_id=db.execute("""
                SELECT c.json,f.yr,f.episodes,f.kind,c.id FROM cards c JOIN facts f USING(id)
                WHERE f.mal=? ORDER BY f.links DESC LIMIT 1""",(mal,)).fetchone()
            doc=json.loads(raw)
            names={key(s) for s in [doc['title']]+doc.get('aliases',[])}
            records[mal]=dict(aliases=names-{''},year=year,kind=kind,episodes=episodes,indexID=local_id)
    finally:
        db.close()
    def matches(row,mal):
        ref=records[mal]
        if key(row.get('title')) not in ref['aliases']:return False
        if str(row.get('year'))!=str(ref['year']):return False
        if row.get('source')=='index' and row.get('slug')!='ref-'+str(ref['indexID']):return False
        return True
    by_id={t['id']:t for t in turns}
    tests=[]
    failed=[]
    for case,targets in expected.items():
        current=by_id.get(case,{})
        cards=current.get('details',[])
        screen=current.get('identifyUI',{}).get('cards',[])
        editions=[next((mal for mal in targets if matches(c,mal)),None) for c in cards]
        top=editions[0] if editions else None
        if not top:failed.append(case+'.firstEdition')
        if any(x is None for x in editions) or len(set(editions))!=len(editions):
            failed.append(case+'.unrelatedEdition')
        answer=key(current.get('body'))
        if top and not any(len(alias)>=3 and alias in answer for mal in targets for alias in records[mal]['aliases']):
            failed.append(case+'.missingName')
        if not cards or len(cards)!=len(screen):failed.append(case+'.missingCard')
        for i,(card,ui) in enumerate(zip(cards,screen)):
            if key(card.get('title'))!=key(ui.get('title')) or not card.get('year') or str(card['year']) not in ui.get('meta',''):
                failed.append(case+f'.card{i}.editionLabel')
        if case in ('iBrothers','cOffline') and (len(editions)!=2 or set(editions)!=set(brothers)):
            failed.append(case+'.bothAdaptations')
        if case in ('iYear','cYear','cOfflineYear') and editions!=list(targets):
            failed.append(case+'.explicitYear')
        if top and records[top]['kind']=='MOVIE' and key(cards[0].get('type')) not in {'movie','pelicula','film'}:
            failed.append(case+'.format')
        tests.append(dict(id=case,topMatch=bool(top),firstMAL=top,firstTitle=cards[0].get('title') if cards else '',
                          editions=editions,shown=len(cards)))
    if suite=='recall':
        ranking=by_id.get('cRecord',{})
        cards=ranking.get('details',[])
        if not cards or not matches(cards[0],2406) or ranking.get('values',[])[:1]!=[records[2406]['episodes']]:
            failed.append('cRecord.episodes')
        for case in ('cVague','cInvented','cImpossible'):
            row=by_id.get(case,{})
            if row.get('titles')!=[] or row.get('route')!='identify' or '?' not in row.get('body',''):
                failed.append(case+'.abstention')
        for case in ('cOffline','cOfflineYear'):
            if by_id.get(case,{}).get('routing',{}).get('status')!='disabled':
                failed.append(case+'.modelDisabled')
    else:
        second=by_id.get('iSecond',{})
        previous=tests[0]['editions']
        if len(previous)==2 and previous[1]:
            edition=previous[1]
            episodes=records[edition]['episodes']
            cards=second.get('details',[])
            if len(cards)!=1 or not matches(cards[0],edition) or second.get('values')!=[episodes] or str(episodes) not in second.get('body',''):
                failed.append('iSecond.episodeReference')
        else:failed.append('iSecond.missingAntecedent')
    cards=[card for r in turns for card in r.get('identifyUI',{}).get('cards',[])]
    return dict(questions=len(tests),firstMatches=sum(x['topMatch'] for x in tests),
                editions=tests,shown=len(cards),decoded_after_scroll=sum(c['loaded'] for c in cards),
                references=sum(c['lookup'] for c in cards),
                controls={k:by_id.get(k,{}).get('route') for k in controls},
                failed=failed)


def run():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--directory',type=Path,required=True,help='Carpeta nueva para mediciones y capturas')
    p.add_argument('--suite',choices=list(suite_turns),default='all')
    p.add_argument('--cases',type=Path,nargs='+',help='Ficheros JSON con casos de conversación')
    p.add_argument('--runtime',type=Path,help='Caché local de compilación del ejecutable Swift de pruebas')
    args=p.parse_args()
    if args.cases:
        from contracts import parse,audit
        cases=parse(args.cases)
        args.suite='batch'
        suite_turns['batch']=len(cases)
    dest=args.directory.resolve()
    if dest.is_relative_to(project):
        p.error('Usa una carpeta de resultados fuera del código del proyecto.')
    dest.mkdir(mode=0o700,parents=True,exist_ok=False)
    env={k:os.environ[k] for k in ('PATH','HOME','TMPDIR','LANG','LC_ALL','USER','LOGNAME','DEVELOPER_DIR','SDKROOT') if k in os.environ}
    with tempfile.TemporaryDirectory(prefix='app.',dir=dest) as tmp:
        src=Path(tmp)/'src'
        shutil.copytree(project,src,ignore=shutil.ignore_patterns('dist','dist-pruebas','.git','*.app','node_modules','.env*','shots'))
        originals=[src/'build.command',src/'Info.plist']
        for name in ('Resources','Sources','Service'):
            originals.extend(x for x in (src/name).rglob('*') if x.is_file() and x.name!='.DS_Store')
        manifest=dict(macOS=platform.mac_ver()[0],architecture=platform.machine(),
                      version=plistlib.loads((src/'Info.plist').read_bytes())['CFBundleShortVersionString'],
                      files={str(x.relative_to(src)):sha256(x.read_bytes()).hexdigest() for x in originals})
        shutil.copy2(root/'Runner.swift',src/'Sources/App.swift')
        shutil.copy2(root/'Batch.swift',src/'Sources/Batch.swift')
        if args.cases:
            inputs=[{k:s[k] for k in ('id','q','follow','shot') if k in s} for s in cases]
            (Path(tmp)/'questions.json').write_text(json.dumps(inputs))
            (dest/'cases.json').write_text(json.dumps(cases,ensure_ascii=False,indent=2))
        ident='local.neko.scenarios.'+uuid.uuid4().hex
        (Path(tmp)/'profile.json').touch(mode=0o600)
        prepare_profile(Path(tmp)/'profile.json',args.suite)
        def execute(*cmd):
            subprocess.run(cmd,env=env,cwd=src,timeout=210,check=True,stdout=subprocess.DEVNULL)
        execute('plutil','-replace','CFBundleIdentifier','-string',ident,'Info.plist')
        execute('plutil','-replace','LSUIElement','-bool','YES','Info.plist')
        runner=sha256((src/'Sources/App.swift').read_bytes()+(src/'Sources/Batch.swift').read_bytes()).hexdigest()
        # Las pruebas con caché solo comparten binarios de la misma compilación.
        # Cada perfil usa un identificador, una copia de los recursos y una firma propios.
        stamp=[platform.mac_ver()[0],subprocess.check_output(['xcrun','swiftc','--version'],env=env).decode(),runner,
               sorted((k,v) for k,v in manifest['files'].items() if not k.startswith('Resources/'))]
        cache=None
        if args.runtime:
            folder=args.runtime.resolve()
            if folder.is_relative_to(project):p.error('El directorio de compilación debe quedar fuera del proyecto')
            folder.mkdir(mode=0o700,parents=True,exist_ok=True)
            cache=folder/sha256(json.dumps(stamp).encode()).hexdigest()
        app=Path(tmp)/'app/Neko.app'
        if cache and cache.is_dir():
            for name in ('MacOS','Helpers'):
                shutil.copytree(cache/name,app/'Contents'/name)
            shutil.copytree(src/'Resources',app/'Contents/Resources')
            shutil.copy2(src/'Info.plist',app/'Contents/Info.plist')
            execute('codesign','--force','--sign','-',str(app))
            execute('codesign','--verify','--deep','--strict',str(app))
        else:
            execute('./build.command',tmp+'/app')
            if cache:
                with tempfile.TemporaryDirectory(dir=cache.parent) as working:
                    build=Path(working)/'build'
                    for name in ('MacOS','Helpers'):
                        shutil.copytree(app/'Contents'/name,build/name)
                    if not cache.exists():
                        try:build.rename(cache)
                        except OSError:
                            if not cache.is_dir():raise
        binary=Path(tmp)/'app/Neko.app/Contents/MacOS/Neko'
        helper=binary.parent.parent/'Helpers/NekoService'
        if not helper.is_file() or not os.access(helper,os.X_OK):
            sys.exit('Falta NekoService')
        manifest['server_sha256']=sha256(helper.read_bytes()).hexdigest()
        manifest['runner_sha256']=runner
        (dest/'build.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2,sort_keys=True)+'\n')
        last={}
        with subprocess.Popen([str(binary),args.suite,str(dest)],cwd=tmp,env=env,stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL) as proc, (dest/'report.jsonl').open('x') as log:
            # Además de las consultas y capturas, cada turno puede esperar
            # hasta 15 segundos por la decisión del modelo local.
            guard=threading.Timer(720+15*suite_turns[args.suite],proc.kill)
            guard.start()
            try:
                for line in proc.stdout:
                    if not line.startswith(b'MIKA '):continue
                    data=json.loads(line[5:])
                    log.write(json.dumps(data,ensure_ascii=False)+'\n')
                    log.flush()
                    print(json.dumps({k:v for k,v in data.items() if k not in ['cards','body','plan','texts','questions','details','sourceDetails','sources','ratings','ratingsUI','factsUI','factsData']},ensure_ascii=False),flush=True)
                    last=data
            finally:
                guard.cancel()
        result=proc.returncode==0 and last.get('ok') is True and last.get('stage')=='complete'
        data=[json.loads(line) for line in (dest/'report.jsonl').read_text().splitlines()]
        turns=[row for row in data if 'id' in row]
        compact=[row for row in data if 'compact' in row]
        def scene(row):
            return next((c[3:] for c in row['scene'].split() if c.startswith('mk-') and c!='mk-scene'),'text')
        def timings(engine):
            values=[row['elapsed_ms'] for row in turns if row['engine']==engine]
            return dict(count=len(values),median_ms=median(values),min_ms=min(values),max_ms=max(values)) if values else dict(count=0)
        summary=dict(ok=result,turns=len(turns),engine={k:timings(k) for k in ['catalog','apple']},
                     routing=routing_summary(turns),
                     fallback=[r['id'] for r in turns if r.get('fallback')],
                     orchestrated=sum(r['server']=='true' and r['child'] for r in turns),
                     steps=Counter(step for r in turns for step in r.get('steps',[])),
                     layouts=Counter(map(scene,turns)),compact=Counter(map(scene,compact)),
                     views=Counter(r['view'] for r in turns if r.get('view')),
                     compactViews=Counter(r['view'] for r in compact if r.get('view')),
                     checks=[r for r in data if 'check' in r],failed=last.get('failed',[]),
                     captures=len(list(dest.glob('*.png'))))
        route=summary['routing']
        if len(turns)!=suite_turns[args.suite]:
            summary['failed'].append('turnCount')
            result=summary['ok']=False
        if route['available']!=route['attempts'] or route['unique']!=route['status']['ok'] or route['failures']:
            summary['failed'].append('routingCoverage')
            result=summary['ok']=False
        if args.suite in ('identify','recall'):
            stats=validate_identification(src/'Resources/NekoIndex.sqlite',turns,args.suite)
            disabled=2 if args.suite=='recall' else 0
            if route['unique']!=suite_turns[args.suite]-disabled or route['status']['disabled']!=disabled:
                stats['failed'].append(args.suite+'.localDecisions')
            ids=[t['id'] for t in turns]
            if len(set(ids))!=len(ids):stats['failed'].append(args.suite+'.duplicate')
            for case in ids:
                if not (dest/f'{case}-1280.png').is_file():stats['failed'].append(case+'.missing1280')
            slim=('iBrothers','iComet','iTypo','iEnglish','iVague','iClue','iYear') if args.suite=='identify' else (
                'cVague','cHint','cLead','cImpossible','cOffline')
            for case in slim:
                if not (dest/f'{case}-860.png').is_file():stats['failed'].append(case+'.missing860')
            summary['identification']=stats
            if stats['failed']:
                summary['failed'].extend(stats['failed'])
                result=summary['ok']=False
        if args.suite=='facts':
            stats=validate_facts(src/'Resources/NekoIndex.sqlite',turns)
            for view in ('ranking','duel','comparison','pace','runtime','profile','calendar'):
                if not summary['compactViews'][view]:stats['failed'].append('compact.'+view)
            summary['facts']=stats
            if stats['failed']:
                summary['failed'].extend(stats['failed'])
                result=summary['ok']=False
        if args.suite=='scores':
            panels=[r for r in turns if r.get('sourceDetails')]
            cards=[c for r in panels for c in r['sourceDetails']]
            source_counts=Counter(s['key'] for c in cards for s in c['sources'])
            used_counts=Counter(s['key'] for c in cards for s in c['sources'] if s['used']=='true')
            rankings=[r for r in turns if 'genreMatches' in r]
            overlaps=[match for r in rankings for match in r['genreMatches']]
            summary['profileGenres']=dict(
                rankings=len(rankings),cards=len(overlaps),matches=Counter(map(len,overlaps)),
                winners=[dict(id=r['id'],title=r['titles'][0],score=r['scores'][0],
                              format=r['plan']['format'],source=r['ratings'].get('source'))
                         for r in rankings if r['titles'] and r['scores']],
                emptyProfile=any(r['id']=='profileEmpty' and r['ok'] for r in turns))
            for row in rankings:
                for width in (1280,860):
                    if not (dest/f"{row['id']}-{width}.png").is_file():
                        summary['failed'].append(f"{row['id']}.missing{width}")
                        result=summary['ok']=False
            summary['reception']=dict(
                modes=Counter(r['ratings']['mode'] for r in panels),cards=len(cards),
                expanded=sum(c['expanded'] for c in cards),sources=source_counts,used=used_counts,
                combined=sum(len(base)>=2 for r in panels for base in r['basis']),
                illustrated=sum(c['poster'] for c in cards),decoded_at_check=sum(c['loaded'] for c in cards),
                decoded_after_scroll=sum(r['decodedAfterScroll'] for r in panels),
                review_panels=sum(bool(c['panel']) for c in cards),review_samples=sum(bool(c['sample']) for c in cards),
                affinities=sum(bool(c['affinity']) for c in cards),
                unavailable=[r['unavailable'] for r in turns if r.get('unavailable')])
        if args.cases:
            summary['audit']=audit(cases,data)
            if summary['audit']['failures'] or route['attempts']!=len(cases) or len(compact)!=len(cases):
                result=summary['ok']=False
        (dest/'summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
        print(json.dumps(summary,ensure_ascii=False),flush=True)
        return int(not result)


if __name__=='__main__':
    sys.exit(run())
