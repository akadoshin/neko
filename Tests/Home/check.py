"""Verifica Inicio en la app nativa con perfiles desechables y un catálogo real."""
import argparse
import json
import os
from hashlib import sha256
from pathlib import Path
import plistlib
import shutil
import subprocess
import sys
import tempfile
import uuid

here=Path(__file__).resolve().parent

def profiles(src,coverage=False,shelves=False):
    entries=(src/'Resources/starters.js').read_text().split('const entries=',1)[1]
    cards=json.JSONDecoder().raw_decode(entries.lstrip())[0]
    titles={slug:dict(slug=slug,title=title,year=str(year),studio=studio,themes=themes,genres=genres,
                      type='Película' if movie else 'Serie',runtime=str(m)+' min',source='jk')
            for slug,title,year,genres,themes,studio,m,movie,rank in cards}
    def profile(key,name,**kwargs):
        values=dict(onboardingDone=True,genres=[],avoidGenres=[],preferredFormat='any',likes=[],dislikes=[],
                    saved=[],history=[],ratingsOnline=False,assistantAI=True,learning=True,rotate=False)
        values.update(kwargs)
        return dict(key=key,name=name,state=values)
    def watched(key,number=1,**kwargs):
        state=dict(number=str(number),seconds=370,duration=1420,next=str(number+1))
        return dict(titles[key],**{**state,**kwargs})
    if shelves:
        saved=[titles[k] for k in ['sousou-no-frieren','naruto','shingeki-no-kyojin','black-clover-tv','horimiya','haikyuu','blue-lock','ao-no-hako']]
        saved += [t for t in titles.values() if t['type']=='Película'][:8]
        return [profile('shelf','Mar',genres=['Aventura','Fantasía'],saved=saved,
                history=[watched('sousou-no-frieren',4),watched('naruto',7)],assistantAI=False)]
    if coverage:
        return [
            profile('ritmo','Juli',genres=['Música','Deportes','Recuentos de la vida','Comedia','Romance'],assistantAI=False),
            profile('tension','Max',genres=['Terror','Misterio','Sobrenatural','Suspenso','Ciencia ficción'],assistantAI=False),
            profile('aventura','Isa',genres=['Aventura','Acción','Fantasía','Drama'],assistantAI=False),
            profile('mezcla','Dani',genres=['Acción','Drama','Comedia','Aventura','Música','Deportes','Romance','Fantasía'],
                    dislikes=[titles['gachiakuta']],avoidGenres=['Terror'],assistantAI=False)
        ]
    progress=[watched('naruto',4),watched('sousou-no-frieren',7,completed=True,seconds=1420)]
    return [
        profile('fantasia','Leo',genres=['Fantasía','Aventura','Acción'],preferredFormat='series',
                likes=[titles['sousou-no-frieren']],dislikes=[titles['gachiakuta']]),
        profile('romance','Luna',genres=['Romance','Recuentos de la vida'],avoidGenres=['Terror','Acción'],
                likes=[titles['horimiya']],dislikes=[titles['ao-no-hako']]),
        profile('cine','Kai',preferredFormat='movie',genres=['Drama','Romance']),
        profile('deportes','Emi',likes=[titles['haikyuu'],titles['blue-lock']]),
        profile('progreso','Sol',history=progress,saved=[titles['black-clover-tv']]),
        profile('pausa','Nico',history=progress,saved=[titles['black-clover-tv']],learning=False),
        profile('local','Mar',genres=['Misterio','Suspenso'],assistantAI=False),
        profile('nuevo','Alex')
    ]

def genreAudit(row,profile,baseline):
    state=profile['state']
    expected=set(state['genres'])
    avoided=set(state['avoidGenres'])
    disliked={item['source']+':'+item['slug'] for item in state['dislikes']}
    issues=[]
    for width in (1280,860):
        group=row['genres'+str(width)]
        prefix=str(width)+'.'
        if group['privateImages']:issues.append(prefix+'private')
        choices=set(group['available'][1:])
        if not baseline and choices!=expected:issues.append(prefix+'tabs')
        if len(group['entries'])!=len(choices)+1:issues.append(prefix+'duplicateTab')
        for e in group['entries']:
            title=e['label']
            name=prefix+(title or 'combined')+'.'
            if e.get('missing'):
                issues.append(name+'missing')
                continue
            if e['scope']!=title:issues.append(name+'scope')
            for flag in ('active','reachable','focus','header','public','positions'):
                if not e[flag]:issues.append(name+flag)
            if e['engine']!='local':issues.append(name+'unexpectedAI')
            if e['overflow']:issues.append(name+'overflow')
            if disliked.intersection(e['ids']):issues.append(name+'dislike')
            if avoided.intersection(e['genres']):issues.append(name+'avoid')
            if e['families']!=len(e['ids']) or e['unique']!=len(e['ids']):issues.append(name+'repeat')
            if title and e['genres'].get(title)!=e['unique']:issues.append(name+'offTopic')
            if not baseline:
                if not e['visible']:issues.append(name+'visible')
                if not e['refreshButton']:issues.append(name+'refreshButton')
                if title and not e['browseButton']:issues.append(name+'browseButton')
                if e['unique']<20 or e['series']<10 or len(e['sizes'])<2:
                    issues.append(name+'limitedSelection')
                if not title and expected.difference(e['genres']):issues.append(name+'coverage')
            if title!=group.get('preview'):continue
            if not e['loaded']:issues.append(name+'noCovers')
            for flag,ok in e['navigation'].items():
                if not ok:issues.append(name+'navigation.'+flag)
            if baseline:continue
            local=e.get('noFeeds',{})
            if not local or local['scope']!=title or local['count']<20 or local['matched']!=local['count'] or not local['public'] or not local['local']:
                issues.append(name+'noFeeds')
            more=e.get('more',{})
            if not more or more['matched']!=more['count'] or more['unique']!=more['count'] or \
                    not more['genreFilter'] or more['excluded'] or more['privateImages'] or more['count']<=e['unique']:
                issues.append(name+'browse')
            if not more.get('loaded') or more['loaded']>=more['count']:issues.append(name+'grid')
            if not more.get('restored') or not more.get('scrollRestored'):issues.append(name+'restore')
            if width==860:
                change=e.get('rotation',{})
                if not change.get('replaced') or change['count']!=change['unique'] or \
                        not all(change[k] for k in ('active','matched','public','rendered')):
                    issues.append(name+'rotation')
        if not group.get('preview'):issues.append(prefix+'preview')
    return issues

def audit(row,profile,baseline,require_apple):
    issues=[]
    a=row['1280']
    b=row['860']
    for width,test in [(1280,a),(860,b)]:
        for check in ['overflow','clipped','noLabel','privateImages','overlap']:
            if test[check]:issues.append(str(width)+'.'+check)
        if test['width']!=width or not test['hero']:issues.append(str(width)+'.layout')
        if not any(test['images']):issues.append(str(width)+'.art')
        if not test['rails']:issues.append(str(width)+'.rows')
    for field in ['hero','slides','engine']:
        if a[field]!=b[field]:issues.append('responsive.'+field)
    if [t['label'] for t in a['rails']]!=[t['label'] for t in b['rails']]:issues.append('responsive.rails')
    if not baseline:
        if a['engine'] not in ('starter','local','apple'):issues.append('engine')
        for w,view in ((1280,a),(860,b)):
            if view['sceneType'] not in ('landscape','portrait'):issues.append(str(w)+'.scene')
        cold=row['profile'] in ['nuevo','pausa']
        if cold and a['engine']!='starter':issues.append('unearnedPersonalization')
        if not cold and a['engine']=='starter':issues.append('missingPersonalization')
        if a['engine']=='apple' and ('Apple Intelligence' not in a['origin'] or row['model']!='available'):
            issues.append('modelEvidence')
        if require_apple and not cold and profile['state']['assistantAI'] and a['engine']!='apple':
            issues.append('appleRequired')
        if not cold and a['scope']!='Para '+profile['name']:issues.append('profileLabel')
        if row['profile']=='cine' and not a.get('movie'):issues.append('cinema')
        checks=row.get('interactions',{})
        for name,value in checks.items():
            if value is False:issues.append('interaction.'+name)
        if a['engine'] in ('apple','local'):
            if len(set(a['slides']))!=len(a['slides']):issues.append('repeat')
            if not a['why']:issues.append('explain')
            if not any('nh-shelf' in r['kind'] for r in a['rails']):issues.append('personalRail')
        state=profile['state']
        if a['engine']=='apple' and not state['assistantAI']:issues.append('aiOff')
        slugs={t['slug'] for t in state['dislikes']}
        if a['slug'] in slugs:issues.append('dislike.hero')
        for rail in a['rails']:
            if 'nh-shelf' in rail['kind'] and slugs.intersection(x['slug'] for x in rail['cards']):
                issues.append('dislike.cards')
        if state['history'] and not any('continue-rail' in t['kind'] for t in a['rails']):issues.append('continue')
    if 'genres1280' in row:issues.extend(genreAudit(row,profile,baseline))
    if 'editorial' in row:
        shelf=row['profile']=='shelf'
        for area in (('library','filter','preferences','privacy','empty') if shelf else ('collection','quick','ratings','podium','detail','news')):
            for width in ('1280','860'):
                name=area+'-'+width
                view=row['editorial'][name]
                if not view.get('ready'):issues.append(name+'.missing')
                issues.extend(name+'.'+flag for flag,ok in view['checks'].items() if not ok)
                if area=='collection' and view.get('engine')=='apple' and row[width]['engine']!='apple':
                    issues.append(name+'.modelEvidence')
                if area=='collection' and require_apple and row[width]['engine']=='apple' and view.get('engine')!='apple':
                    issues.append(name+'.appleRequired')
        if shelf:return issues
        first=row['editorial']['collection-1280']
        second=row['editorial']['collection-860']
        if (first.get('title'),first.get('slugs'))!=(second.get('title'),second.get('slugs')):
            issues.append('collection.responsive')
    return issues

def run():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('output',type=Path)
    p.add_argument('--source',type=Path,default=here.parents[1])
    p.add_argument('--profiles',nargs='+')
    p.add_argument('--prepare',action='store_true',help='Solo compila los ejecutables Swift para --runtime')
    p.add_argument('--runtime',type=Path,help='Reutilizar el ejecutable si las fuentes Swift no cambiaron')
    p.add_argument('--require-apple',action='store_true',help='Exigir confirmación de Apple Intelligence en todos los perfiles con preferencias y la IA habilitada')
    p.add_argument('--baseline',action='store_true')
    p.add_argument('--coverage',action='store_true',help='Recorrer los géneros de cuatro perfiles en dos anchos')
    p.add_argument('--editorial',action='store_true',help='Probar portada, colección, vista rápida y Novedades en dos anchos')
    p.add_argument('--shelves',action='store_true',help='Mi lista y Preferencias con un perfil aislado')
    args=p.parse_args()
    if args.prepare and not args.runtime:p.error('--prepare requiere --runtime')
    if args.shelves:
        args.editorial=True
        args.profiles=['shelf']
    if args.editorial:
        if args.baseline or args.coverage:p.error('--editorial es un recorrido independiente')
        if not args.profiles:args.profiles=['fantasia','local']
        if set(args.profiles).intersection({'nuevo','pausa'}):p.error('La prueba editorial requiere perfiles con preferencias activas')
    os.umask(0o077)
    source=args.source.resolve()
    dest=args.output.resolve()
    if dest.is_relative_to(source):p.error('Los resultados deben quedar fuera del proyecto.')
    dest.mkdir(mode=0o700,parents=True,exist_ok=False)
    environment={k:os.environ[k] for k in ('PATH','HOME','TMPDIR','LANG','LC_ALL','USER','LOGNAME','DEVELOPER_DIR','SDKROOT') if k in os.environ}
    selected=profiles(source,args.coverage,args.shelves)
    if args.profiles:selected=[r for r in selected if r['key'] in args.profiles]
    if not selected or args.profiles and len(selected)!=len(args.profiles):p.error('Perfiles inválidos')
    def save(name,data):
        (dest/name).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
    save('profiles.json',selected)
    with tempfile.TemporaryDirectory(dir=dest) as path:
        tmp=Path(path)
        src=tmp/'src'
        src.mkdir()
        for name in ('Sources','Resources','Service'):shutil.copytree(source/name,src/name)
        for name in ('build.command','Info.plist'):shutil.copy2(source/name,src/name)
        manifest={str(f.relative_to(src)):sha256(f.read_bytes()).hexdigest() for f in src.rglob('*') if f.is_file()}
        save('build.json',manifest)
        shutil.copy2(here/'Runner.swift',src/'Sources/App.swift')
        for name in ('inspect.js','interact.js'):shutil.copy2(here/name,tmp/name)
        if args.coverage:shutil.copy2(here/'coverage.js',tmp/'coverage.js')
        if args.editorial:shutil.copy2(here/('shelves.js' if args.shelves else 'editorial.js'),tmp/'editorial.js')
        shutil.copy2(dest/'profiles.json',tmp/'profiles.json')
        info=plistlib.loads((src/'Info.plist').read_bytes())
        info.update(CFBundleIdentifier='local.neko.homeqa.'+uuid.uuid4().hex,LSUIElement=True)
        (src/'Info.plist').write_bytes(plistlib.dumps(info))
        save('harness.json',{p.name:sha256(p.read_bytes()).hexdigest() for p in here.iterdir() if p.is_file()})
        cache=None
        if args.runtime:
            runtime=args.runtime.resolve()
            if runtime.is_relative_to(source):p.error('La caché debe quedar fuera del proyecto')
            runtime.mkdir(mode=0o700,parents=True,exist_ok=True)
            fingerprint=sorted((k,v) for k,v in manifest.items() if not k.startswith('Resources/'))
            compiler=subprocess.check_output(['xcrun','swiftc','--version'],env=environment)
            cache=runtime/sha256(json.dumps(fingerprint).encode()+compiler+(here/'Runner.swift').read_bytes()).hexdigest()
        app=tmp/'run/Neko.app'
        if cache and cache.is_dir():
            for directory in ('MacOS','Helpers'):shutil.copytree(cache/directory,app/'Contents'/directory)
            shutil.copytree(src/'Resources',app/'Contents/Resources')
            shutil.copy2(src/'Info.plist',app/'Contents/Info.plist')
            for args2 in [['--force','--sign','-'],['--verify','--strict','--deep']]:
                subprocess.run(['codesign',*args2,str(app)],cwd=src,env=environment,check=True,timeout=60)
        else:
            subprocess.run(['./build.command',str(tmp/'run')],cwd=src,env=environment,check=True,timeout=210)
            if cache:
                with tempfile.TemporaryDirectory(dir=runtime) as work:
                    saved=Path(work)/'build'
                    for directory in ('MacOS','Helpers'):shutil.copytree(app/'Contents'/directory,saved/directory)
                    if not cache.exists():saved.rename(cache)
        if args.prepare:return 0
        binary=tmp/'run/Neko.app/Contents/MacOS/Neko'
        rows=[]
        with (dest/'report.jsonl').open('w') as file,(dest/'stderr.log').open('w') as log:
            with subprocess.Popen([str(binary),str(dest)],env=environment,cwd=tmp,stdout=subprocess.PIPE,stderr=log) as process:
                for line in process.stdout:
                    if not line.startswith(b'HOME '):continue
                    row=json.loads(line[5:])
                    if '1280' in row:
                        row['errors']=audit(row,selected[len(rows)],args.baseline,args.require_apple)
                        if args.editorial and 'editorial' not in row:row['errors'].append('editorial.missing')
                        rows.append(row)
                        print(row['profile'],row['settled_ms'],row['1280']['engine'],row['1280']['hero'],row['errors'],flush=True)
                    else:print(row,flush=True)
                    file.write(json.dumps(row,ensure_ascii=False)+'\n')
                    file.flush()
        errors={r['profile']:r['errors'] for r in rows if r['errors']}
        if process.returncode!=0 or len(rows)!=len(selected):errors['runner']=[process.returncode,len(rows)]
        if not args.baseline and {'fantasia','romance'} <= {r['profile'] for r in rows}:
            if len(set(t['1280']['hero'] for t in rows if t['profile'] in ('fantasia','romance')))<2:errors['contrast']=['hero']
        summary=dict(version=info['CFBundleShortVersionString'],profiles=len(rows),issues=errors,
                     captures=len(list(dest.glob('*.png'))),
                     results={r['profile']:dict(first_ms=r['first_ms'],settled_ms=r['settled_ms'],engine=r['1280']['engine'],
                                hero=r['1280']['hero'],why=r['1280']['why'],rails=[t['label'] for t in r['1280']['rails']]) for r in rows})
        summary['art']={kind:sum(r[w]['sceneType']==kind for r in rows for w in ('1280','860'))
                        for kind in ['landscape','portrait','missing']}
        if args.coverage:
            summary['coverage']={r['profile']:{
                w:{e['label'] or 'all':{k:v for k,v in e.items() if k not in ['ids','genres']}
                   for e in r['genres'+w]['entries']} for w in ('1280','860')} for r in rows}
        if args.editorial:summary['editorial']={r['profile']:r.get('editorial',{}) for r in rows}
        save('summary.json',summary)
        return int(bool(errors))
if __name__=='__main__':sys.exit(run())
