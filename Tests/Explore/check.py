"""Verify Explore in the native app with disposable profiles and a real catalog."""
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

def profiles(src):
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
    progress=[watched('naruto',4),watched('sousou-no-frieren',7,completed=True,seconds=1420)]
    return [
        profile('fantasia','Leo',genres=['Fantasía','Aventura','Acción'],preferredFormat='series',
                likes=[titles['sousou-no-frieren']],dislikes=[titles['gachiakuta']],
                history=progress,saved=[titles['black-clover-tv']]),
        profile('romance','Luna',genres=['Romance'],assistantAI=False),
    ]

def journey(args):
    steps=[]
    for width in (1280,860):
        def step(name,action='',wait='',delay=300,capture=False):
            if name in ('start','action','all','any','restore','title','mika'):
                wait="("+wait+") && [...document.querySelectorAll('.discovery .grid .hit:not([data-source=hl]):not([data-source=ht]) img')].some(i=>i.naturalWidth>0)"
            step=dict(name=f'{name}-{width}',action=action,wait=wait,delay=delay,capture=capture)
            if name=='start':step['width']=width
            steps.append(step)
        hits="d('.discovery .grid .hit')"
        ready=f"!qa.open() && {hits}"
        opening="qa.click('.ne-toggle')"
        apply="qa.click('.ne-apply')"
        clear="qa.click('.ne-clear')"
        step('start',"nekoCommand('browse')",hits,1050,True)
        if args.baseline:
            step('action',"qa.legacyGenre()",hits+" && d('.filters .applied')",950,True)
            continue
        step('keeptext',"qa.input('.ne-query','Frie');"+opening+";qa.click('.ne-reset');qa.click('.ne-topics summary');qa.lower();qa.click('.ne-cancel')",
             ready+" && d('.ne-query').value==='Frie' && document.activeElement===d('.ne-toggle') && d('#main').scrollTop<1")
        step('applyempty',"qa.input('.ne-query','');"+opening+";qa.genre('Acción');d('.ne-form').requestSubmit()",
             ready+" && d('.ne-chip')?.innerText.includes('Acción')")
        step('clearentry',clear,ready)
        step('draft',opening,"qa.open()")
        step('partial',"qa.field('from',2010);qa.field('to','');qa.field('score',12)",
             "d('.ne-apply').disabled && d('[data-field=from]').getAttribute('aria-invalid')==='false' && d('[data-field=score]').getAttribute('aria-invalid')==='true'")
        step('correctscore',"qa.field('score','')","!d('.ne-apply').disabled")
        step('invalid',"qa.field('from',2025);qa.field('to',2010)",
             "d('.ne-apply').disabled && d('.ne-preview.error')",190)
        step('panel',"qa.genre('Acción');qa.genre('Fantasía');qa.click('.ne-mode[data-mode=exclude]');"
                     "qa.genre('Romance');qa.genre('Comedia',2);qa.dates();qa.field('maxEpisodes',26)",
              "qa.open() && qa.all('.ne-panel [data-selection=include]').length===2 && "
              "qa.all('.ne-panel [data-selection=exclude]').length===1 && d('.ne-panel [data-genre=Romance][aria-pressed=true]')",360,True)
        if width==860:
            step('lower',"qa.lower()",
                 "d('.ne-apply').getBoundingClientRect().bottom <= innerHeight + 1",275,True)
        step('all',apply,ready,800,True)
        step('limited',"qa.input('.ne-query','zzq987')",
             "d('.na-option[data-kind=widen]') && d('.ne-chip[data-kind=exclude]')")
        step('erase',"qa.click('.ne-erase')",
             "!d('.ne-query').value && !d('.na-option') && d('.ne-chip[data-kind=exclude]')")
        step('edit',opening,"qa.open()")
        step('any',"qa.click('.ne-match');"+apply,ready,800,True)
        step('save',"qa.click('.ne-save')","d('.ne-saved')")
        step('clear',clear,ready)
        if width==860:
            step('other',"nekoCommand('browse')",hits,500,True)
            steps[-1]['switch']='romance'
            step('manual',"qa.input('.ne-form .ne-query','Series de fantasía sin romance');"
                 "qa.click('.ne-interpret')","d('.discovery')?.dataset.ai==='manual'",600,True)
            step('owner',"nekoCommand('browse')",hits,500,True)
            steps[-1]['switch']='fantasia'
        step('restore',"qa.click('.ne-saved')",ready,700,True)
        step('scroll',"d('#main').scrollTo({top:3400,behavior:'instant'})",
             "d('#main').scrollTop>800",475,True)
        step('library',"nekoCommand('saved')","d('.favorites .grid .hit')")
        step('back',"nekoCommand('back')",ready,550,True)
        step('top',"qa.click('.list-top')","d('#main').scrollTop<1")
        step('forget',"qa.click('.ne-forget')","!d('.ne-saved')")
        step('reset',clear,ready)
        step('unlimited',"qa.input('.ne-query','Frieren')",
             "d('.na-option[data-kind=search]') && !d('.na-option[data-kind=widen]')")
        step('title',"qa.search('Frieren')",hits+" && d('.grid .hit[data-slug*=frieren]')",850,True)
        step('typo',"qa.search('Freiren')","d('.ne-idea')?.innerText.includes('Frieren')",470,True)
        step('corrected',"qa.click('.ne-idea')",hits+" && d('.grid .hit[data-slug*=frieren]')",450)
        step('empty',"qa.search('zzqwerty9876xyz')","d('.discovery') && !d('.grid .hit')",425,True)
        step('recover',clear,ready)
        step('years',opening,"qa.open()")
        step('dates',"qa.dates();"+apply,ready)
        step('mika',"qa.input('.ne-form .ne-query','Series de fantasía sin romance');"
                    "qa.click('.ne-interpret')",
             "d('.discovery')?.dataset.ai && !['busy','pending','loading'].includes(d('.discovery').dataset.ai)",
             800,True)
        step('clean',clear,ready)
        if width==1280:
            step('sentence',"qa.search('Series de fantasía sin romance entre 2010 y 2025 con máximo 26 episodios')",
                 "(d('.discovery')?.dataset.ai==='ok'||d('.discovery')?.dataset.ai==='manual') && d('.ne-chip[data-kind=episodes]') && "+ready,700,True)
            step('new',clear,ready)
        step('advanced',opening,"qa.open()")
        step('options',"qa.pick('Formato','Series');qa.pick('Ordenar por','Mejor valoradas');"
             "qa.field('studio','Madho');qa.field('score',7);qa.click('.ne-topics summary');"
             "qa.click('.ne-panel [data-theme=Magia]');qa.lower()",
             "d('.ne-topics').open && !d('.ne-apply').disabled",450,True)
        step('ranked',apply,ready,800,True)
        step('rating',"const first=d('.grid .hit');first.focus({preventScroll:true});"
             "first.scrollIntoView({block:'center',behavior:'instant'})",
             "document.activeElement===d('.grid .hit')",525,True)
        step('unseen',"d('#main').scrollTo({top:0,behavior:'instant'});qa.click('.ne-pick[title^=Ocultar]')",
             "d('.ne-chip[data-kind=unseen]') && "+ready,425,True)
        step('unrank',clear,ready)
        if width==1280:
            step('personal',"qa.click('.ne-pick')","d('.ne-chip[data-kind=sort]') && "+ready,500,True)
            step('remove',"qa.click('.ne-chip[data-kind=sort]')",ready)
            step('close',opening,"qa.open()")
            step('cancel',"qa.genre('Romance');qa.click('.ne-cancel')",ready)
    return steps

def audit(row,args):
    issues=[]
    name,_,width=row['name'].rpartition('-')
    for key in ['overflow','clipped','noLabel','privateImages']:
        if row[key]:issues.append(key)
    if row['width']!=int(width) or row['height']!={'1280':805,'860':550}[width]:issues.append('size')
    if name in ('start','action','all','any','restore','title','mika') and not row['images']:issues.append('art')
    if args.baseline:
        if name=='action' and not row['count']:issues.append('legacyResults')
        return issues
    if name=='library':return issues
    if name in ('all','any','title','mika','back'):
        count=''.join(x for x in row['label'] if x.isdigit())
        if not count or int(count)!=row['count']:issues.append('count')
    if row['panel']!=(name in ('draft','partial','correctscore','invalid','panel','lower','edit','years','close','advanced','options')):issues.append('panel')
    filters=[]
    if name=='typo' and not row['ideaVisible']:issues.append('suggestionBelowFold')
    if name in ('empty','typo'):
        if row['count'] or row['hits']:issues.append('empty')
        if not any(row['explanation']):issues.append('emptyHint')
    elif not row['count']:issues.append('noResults')
    if name in ('all','any','save','restore','scroll','back','top','forget'):
        if row['bad']['duplicate']:issues.append('duplicate')
        filters.extend(['dates','romance','episodes','all' if name=='all' else 'any'])
        if len(row['chips'])<3:issues.append('chips')
    if name in ('clear','reset','recover','clean','remove','cancel','unrank'):
        if row['chips'] or row['query']:issues.append('reset')
    if name=='other' and (row['saved'] or row['chips'] or row['query']):issues.append('profileLeak')
    if name in ('save','clear','restore','back','owner') and len(row['saved'])!=1:issues.append('bookmark')
    if name=='forget' and row['saved']:issues.append('forget')
    if name in ('title','corrected') and not any('frieren' in hit for hit in row['hits']):issues.append('title')
    if name in ('scroll','back'):
        if row['scrollTop']<800 or int(row.get('first',0))<1:issues.append('scroll')
        if row['loaded']>=row['count']:issues.append('virtualization')
    if name in ('dates','mika'):filters.append('dates')
    if name=='rating' and not row['visibleScore']:issues.append('scoreHidden')
    if name in ('ranked','unseen','rating'):
        filters.extend(['studio','theme','rating','order'])
        if row['types']!=['Serie']:issues.append('format')
        if not row['loaded'] or row['scoreBadges']!=row['loaded']:issues.append('ratingBadges')
        if not row['reasons'] or any('/10' not in t for t in row['reasons']):issues.append('ratingText')
        if name=='unseen' and row['watched']:issues.append('watched')
        if name=='ranked' and not row['watched']:issues.append('missingFavorite')
    if name=='invalid' and not row['errorHint']:issues.append('rangeValidation')
    if name=='panel' and not row['preview']:issues.append('preview')
    if name=='manual':
        if row['engine']!='manual':issues.append('disabledModel')
        filters.extend(['fantasy','romance'])
    if name=='personal' and ('gachiakuta' in row['hits'] or not row['reasons']):issues.append('preference')
    if name=='sentence':filters.extend(['dates','episodes'])
    if name in ('mika','sentence'):
        if args.require_apple and row['engine']!='ok':issues.append('apple')
        if row['engine']=='ok':
            filters.extend(['fantasy','romance'])
            if row['types']!=['Serie']:issues.append('format')
    for test in filters:
        if row['bad'][test]:issues.append(test)
    return issues

def compare(rows,args):
    if args.baseline:return {}
    tests={}
    data={r['name']:r for r in rows}
    for width in (1280,860):
        def get(name):return data[f"{name}-{width}"]
        if get('unseen')['count']>=get('ranked')['count']:tests[f'unseen-{width}']='history ignored'
        if get('panel')['count']!=get('draft')['count']:tests[f'draft-{width}']='preview changed results'
        if get('all')['count']>=get('any')['count']:tests[f'match-{width}']='all >= any'
        if get('scroll').get('first')!=get('back').get('first'):tests[f'anchor-{width}']='position'
        for name in ('restore','back','forget'):
            for k in ('count','chips'):
                if get(name)[k]!=get('any')[k]:tests[f'{name}-{width}.{k}']='not preserved'
    return tests

def run():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('output',type=Path)
    p.add_argument('--source',type=Path,default=here.parents[1])

    p.add_argument('--prepare',action='store_true',help='Only compile the Swift executables for --runtime')
    p.add_argument('--runtime',type=Path,help='Reuse the executable if Swift sources are unchanged')
    p.add_argument('--require-apple',action='store_true',help='Require real Apple Intelligence interpretation')
    p.add_argument('--baseline',action='store_true')
    args=p.parse_args()
    if args.prepare and not args.runtime:p.error('--prepare requires --runtime')
    os.umask(0o077)
    source=args.source.resolve()
    dest=args.output.resolve()
    if dest.is_relative_to(source):p.error('Keep output outside the project.')
    dest.mkdir(mode=0o700,parents=True,exist_ok=False)
    environment={k:os.environ[k] for k in ('PATH','HOME','TMPDIR','LANG','LC_ALL','USER','LOGNAME','DEVELOPER_DIR','SDKROOT') if k in os.environ}
    selected=profiles(source)
    steps=journey(args)
    def save(name,data):
        (dest/name).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
    save('profiles.json',selected)
    save('journey.json',steps)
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
        for name in ('profiles.json','journey.json'):shutil.copy2(dest/name,tmp/name)
        info=plistlib.loads((src/'Info.plist').read_bytes())
        info.update(CFBundleIdentifier='local.neko.exploreqa.'+uuid.uuid4().hex,LSUIElement=True)
        (src/'Info.plist').write_bytes(plistlib.dumps(info))
        save('harness.json',{p.name:sha256(p.read_bytes()).hexdigest() for p in here.iterdir() if p.is_file()})
        cache=None
        if args.runtime:
            runtime=args.runtime.resolve()
            if runtime.is_relative_to(source):p.error('Keep the cache outside the project')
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
        model='unknown'
        with (dest/'report.jsonl').open('w') as file,(dest/'stderr.log').open('w') as log:
            with subprocess.Popen([str(binary),str(dest)],env=environment,cwd=tmp,stdout=subprocess.PIPE,stderr=log) as process:
                for line in process.stdout:
                    if not line.startswith(b'QA '):continue
                    row=json.loads(line[3:])
                    if 'model' in row:model=row['model']
                    if 'name' in row:
                        row['errors']=audit(row,args)
                        rows.append(row)
                        print(row['name'],row['elapsed_ms'],row['count'],row['errors'],flush=True)
                    else:print(row,flush=True)
                    file.write(json.dumps(row,ensure_ascii=False)+'\n')
                    file.flush()
        errors={r['name']:r['errors'] for r in rows if r['errors']}
        if process.returncode!=0 or len(rows)!=len(steps):errors['runner']=[process.returncode,len(rows)]
        else:errors.update(compare(rows,args))
        if args.require_apple and model!='available':errors['model']=model
        summary=dict(model=model,version=info['CFBundleShortVersionString'],steps=len(rows),issues=errors,
                     captures=len(list(dest.glob('*.png'))),
                     results={r['name']:dict(elapsed_ms=r['elapsed_ms'],count=r['count'],engine=r['engine']) for r in rows})
        save('summary.json',summary)
        return int(bool(errors))
if __name__=='__main__':sys.exit(run())
