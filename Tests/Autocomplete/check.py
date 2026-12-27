"""Autocompletado de Neko en un proceso WebKit con almacenamiento desechable."""
from pathlib import Path
from importlib.util import spec_from_file_location, module_from_spec
import sys

here=Path(__file__).resolve().parent
# Se comparte el ejecutor, el compilador, los perfiles efímeros y la captura de Explorar.
spec=spec_from_file_location("neko_explore_qa",here.parent/'Explore'/'check.py')
runner=module_from_spec(spec)
spec.loader.exec_module(runner)

class Assets:
    parents=here.parents
    def __truediv__(self,name):
        if name=='Runner.swift':return here.parent/'Explore'/name
        return here/name
    def iterdir(self):
        yield from here.iterdir()
        yield self/'Runner.swift'

descriptions=[
    ('Niña rara conectada al internet mundo alterno, que serie es?','serial-experiments-lain'),
    ('hay una serie de dos hermanos que son alquimistas, como se llama?','fullmetal-alchemist-brotherhood'),
    ('hermanos alquimistas','fullmetal-alchemist-brotherhood'),
    ('humanidad vive tras muros para protegerse de gigantes','shingeki-no-kyojin'),
    ('padre espía madre asesina y niña lee mentes','spy-x-family'),
    ('aventuras de una elfa después de derrotar al rey demonio','sousou-no-frieren'),
    ('un estudiante encuentra un cuaderno de la muerte','death-note'),
    ('padres convertidos en cerdos','el-viaje-de-chihiro'),
    ('un héroe calvo que derrota a todos de un puñetazo','one-punch-man'),
    ('un niño descubre que su padre es un cazador','hunter-x-hunter'),
    ('voleibol','haikyuu'),
    ('viajes en el tiempo','steins-gate'),
    ('a school volleyball team','haikyuu'),
    ('two brothers who are alchemists','fullmetal-alchemist-brotherhood'),
]

def journey(args):
    steps=[]
    for width in (1280,860):
        def step(name,action='',wait='',delay=120,capture=False):
            task=dict(name=f'{name}-{width}',action=action,wait=wait or "true",delay=delay,capture=capture)
            if name=='start':task['width']=width
            steps.append(task)
        step('start',"qa.tally.feed=qa.tally.list=0;nekoCommand('home')","d('.homepage') && d('.hero-copy')",400)
        focus="document.activeElement===d('#query')"
        if args.baseline:
            step('focus',"nekoCommand('search')",focus,360,True)
            step('prefix',"qa.input('Frie')","d('.results .grid .hit[data-slug*=frieren]')",450,True)
            step('back',"nekoCommand('back')","d('.homepage')",350)
            continue
        pop="qa.all().length>0"
        closed="!qa.pop()"
        home="d('.homepage')"
        local="d('.discovery') && d('.grid .hit')"
        frieren="qa.has('sousou-no-frieren')"
        sem="qa.pop()?.dataset.vector==='ok' && qa.kind('semantic')"
        step('focus',"nekoCommand('search')",focus+' && '+pop,370,True)
        step('prefix',"qa.input('Frie')",frieren,460,True)
        step('wheel',"qa.wheel(68)","d('.na-list').scrollTop>0")
        step('zoom',"if(!qa.wheel(-68,true))throw Error('Zoom bloqueado')","d('.na-list').scrollTop>0")
        step('reverse',"qa.wheel(-120)","d('.na-list').scrollTop<=0")
        step('pageforward',"qa.key('PageDown')","qa.all().findIndex(n=>n.getAttribute('aria-selected')==='true')>0")
        step('pageback',"qa.key('PageUp')","qa.all()[0]?.getAttribute('aria-selected')==='true'")
        step('reopen',"qa.key('Escape');qa.input('Frie')",frieren)
        step('first',"qa.key('ArrowDown')","qa.field().getAttribute('aria-activedescendant')",170,True)
        step('second',"qa.key('ArrowDown')")
        step('previous',"qa.key('ArrowUp')")
        step('escape',"qa.key('Escape')",closed,470)
        step('alias',"qa.input('Attack on Titan')","qa.has('shingeki-no-kyojin')",400,True)
        step('last',"qa.key('ArrowUp')","qa.field().getAttribute('aria-activedescendant')",220)
        step('tab',"qa.key('Tab')",closed)
        step('complete',"qa.input('Frie');qa.key('ArrowRight')","qa.field().value.toLowerCase().includes('frieren')",260)
        step('edition',"qa.input('Frieren 2')","qa.has('sousou-no-frieren-2nd-season')",270)
        step('spanish',"qa.input('Ataque a los Titanes')","qa.has('shingeki-no-kyojin')")
        step('typo',"qa.input('Freiren')",frieren,425,True)
        step('race',"qa.input('niña rara conectada al internet mundo alterno');"
             "await new Promise(r=>setTimeout(r,190));"
             "for(const x of ['nar','naru','narut','Naruto'])qa.input(x)","qa.has('naruto')",670)
        step('clear',"qa.clear()","!d('#query').value",250)
        step('private',"qa.input('persona@example.invalid')",closed,510)
        step('link',"qa.input('https://jkanime.net/sousou-no-frieren/')",closed,510)
        step('ime',"qa.composition(true,'ブラッ');qa.key('Enter',true)",'',430)
        step('japanese',"qa.composition(false,'ブラッククローバー')","qa.has('black-clover-tv')",490,True)
        step('exact',"qa.input('Frieren')",frieren)
        step('choose',"qa.key('ArrowDown')","qa.field().getAttribute('aria-activedescendant')",150)
        step('detail',"qa.key('Enter')","d('.sheet')?.dataset.slug==='sousou-no-frieren' && d('.sheet .chapter')",500,True)
        step('back',"nekoCommand('back')",home+" && !d('.sheet')",320)
        step('semantic',"nekoCommand('search');qa.input('niña rara conectada al internet mundo alterno')",sem,580,True)
        step('story',"qa.key('Enter')","d('.results.na-story .na-feature .hit img')?.naturalWidth>0",450,True)
        step('storyback',"nekoCommand('back')",home,290)
        step('brothers',"nekoCommand('search');qa.input('dos hermanos que son alquimistas')",sem+" && qa.all().some(n=>/fullmetal/.test(n.dataset.slug))",500,True)
        if width==1280 and not args.baseline:
            for index,(text,_) in enumerate(descriptions):
                step('clue'+str(index),"qa.input("+repr(text)+")",sem,140)
        step('filters',"qa.input('Series de fantasía sin romance entre 2010 y 2025')","qa.kind('filter')",500,True)
        step('apply',"qa.click('filter')",local+" && d('.ne-chip[data-kind=years]') && d('.ne-chip[data-kind=exclude]')",500,True)
        step('localfocus',"qa.focus('.ne-query')","document.activeElement===d('.ne-query')",380)
        step('local',"qa.input('Frie','.ne-query')",frieren,500,True)
        step('localescape',"qa.key('Escape')",closed,190)
        step('localopen',"qa.input('Frieren','.ne-query')",frieren)
        step('localdetail',"qa.click('sousou-no-frieren')","d('.sheet')?.dataset.slug==='sousou-no-frieren' && d('.sheet .chapter')",350)
        step('localback',"nekoCommand('back')",local+" && !d('.sheet')",290)
        step('reset',"d('.ne-clear').click()",local+" && !d('.ne-chip')",250)
        step('localtitle',"qa.input('Frieren','.ne-query');d('.ne-form').requestSubmit()",
             local+" && d('.ne-chip[data-kind=title]') && d('.grid .hit[data-slug*=frieren]')",470)
        step('title',"nekoCommand('search');qa.input('Naruto')","qa.has('naruto')",210)
        step('submit',"qa.key('Enter')","d('.results .grid .hit[data-slug=naruto]')",510,True)
        step('restore',"nekoCommand('back')",local+" && d('.ne-chip[data-kind=title]')",370)
        step('return',"nekoCommand('home')",home,360)
        if width==1280:
            step('raw',"await qa.verifyVector('niña rara conectada al internet mundo alterno')")
            step('rawsecond',"await qa.verifyVector('dos hermanos que son alquimistas')")
        if width==860:
            step('other',"nekoCommand('search')",focus+' && '+pop,520,True)
            steps[-1]['switch']='romance'
            step('disabled',"qa.input('niña rara conectada al internet mundo alterno')",'',920,True)
            step('manual',"qa.input('Frieren')",frieren,280)
            step('owner',"nekoCommand('search')",focus+' && '+pop,460)
            steps[-1]['switch']='fantasia'
    return steps

def audit(row,args):
    issues=[]
    name,_,width=row['name'].rpartition('-')
    if row['width']!=int(width) or row['height']!={'1280':805,'860':550}[width]:issues.append('size')
    if args.baseline:
        if row['count']:issues.append('baselineOption')
        if name=='prefix' and not row['results']:issues.append('noResults')
        return issues
    for field in ('overflow','menuClipped','privateImages'):
        if row[field]:issues.append(field)
    if row['menus']>1:issues.append('overlap')
    if row['count']:
        for field in ('accessible','selectedVisible','selectedSync','focus'):
            if not row[field]:issues.append(field)
        if len(set(row['slugs']))!=len(row['slugs']):issues.append('duplicates')
    if name in ('focus','prefix','wheel','zoom','reverse','pageforward','pageback','reopen','first','second','previous','escape','alias','spanish','last','tab','complete','edition','typo','race',
                'clear','private','link','ime','japanese','exact','choose'):
        if row['route']!='home' or row['detail']:issues.append('prematureNavigation')
        if any(row['requested'].values()):issues.append('remoteFragment')
    if name in ('escape','tab','private','link','ime','localfocus','localescape','detail','localdetail','submit','apply','localtitle','reset'):
        if row['menus']:issues.append('unexpectedList')
    if name in ('first','second','previous','choose'):
        if not row['selected'] or row['query']!=('Frieren' if name=='choose' else 'Frie'):issues.append('keyboard')
    if name in ('prefix','first','previous','typo','exact','choose','local','localopen','manual'):
        if row['first']!='sousou-no-frieren':issues.append('title')
    if name in ('alias','spanish') and row['first']!='shingeki-no-kyojin':issues.append('alias')
    if name=='edition' and row['first']!='sousou-no-frieren-2nd-season':issues.append('season')
    if name=='race' and (row['first']!='naruto' or 'serial-experiments-lain' in row['slugs']):issues.append('late')
    if name=='complete' and row['first']!='sousou-no-frieren':issues.append('completion')
    if name=='last' and row['selectedIndex']!=row['count']-1:issues.append('lastOption')
    if name=='story':
        if row['storyTitle']!='serial-experiments-lain':issues.append('storyResult')
        if not row['storyVisible']:issues.append('storyImage')
    if name=='reset' and row['query']:issues.append('resetValue')
    if name=='other' and row['marked']:issues.append('profileLeak')
    if name=='local' and 'sousou-no-frieren-2nd-season' in row['slugs']:issues.append('filteredSeason')
    if name=='clear' and row['query']:issues.append('notClear')
    if name=='japanese' and row['first']!='black-clover-tv':issues.append('imeTitle')
    if name.startswith('clue'):
        expected=descriptions[int(name[4:])][1]
        if row['engine']!='ok' or row['suggested'][:1]!=[expected]:issues.append('incorrectSemanticResult')
    if name=='semantic' and ('serial-experiments-lain' not in row['suggested'][:3] or row['engine']!='ok'):issues.append('semantic')
    if name=='brothers' and (not any('fullmetal' in x for x in row['suggested'][:3]) or row['engine']!='ok'):issues.append('brothers')
    if name=='filters' and 'filter' not in row['kinds']:issues.append('missingFilter')
    if name in ('apply','localfocus','local','localescape','localopen','localdetail','localback'):
        if not row['filtered'] or row['filterErrors'] or len(row['chips'])<4:issues.append('criteria')
    if name in ('detail','localdetail') and row['detail']!='sousou-no-frieren':issues.append('edition')
    if name=='submit' and (not row['results'] or row['hits'][:1]!=['naruto']):issues.append('explicit')
    if name in ('raw','rawsecond'):
        title='Lain' if name=='raw' else 'Fullmetal'
        if not any(title in r['title'] and r['semantic'] and
                   set(r['signals']).intersection(('spanish','multilingual')) for r in row['vector']):
            issues.append('noVectorSignal')
    if name=='disabled' and (row['engine'] in ('ok','pending') or 'semantic' in row['kinds']):issues.append('disabled')
    return issues

def compare(rows,args):
    if args.baseline:return {}
    indexed={r['name']:r for r in rows}
    issues={}
    for width in (1280,860):
        def step(name):return indexed[f'{name}-{width}']
        if step('first')['selectedIndex']!=0 or step('second')['selectedIndex']!=1 or step('previous')['selectedIndex']!=0:
            issues[f'keyboard-{width}']='movement'
        if step('apply')['chips']!=step('localback')['chips']:issues[f'localback-{width}']='filters'
        if step('localtitle')['chips']!=step('restore')['chips']:issues[f'restore-{width}']='selection'
        if step('submit')['requested']['feed']<=step('title')['requested']['feed']:issues[f'network-{width}']='missing explicit feed'
        if step('story')['requested']!=step('back')['requested']:issues[f'vectors-{width}']='description sent to catalog'
        if width==1280:
            for i in range(len(descriptions)):
                if step('clue'+str(i))['requested']!=step('brothers')['requested']:
                    issues['clue'+str(i)]='description sent to catalog'
    return issues

if __name__=='__main__':
    runner.here=Assets()
    runner.__doc__=__doc__
    runner.journey=journey
    runner.audit=audit
    runner.compare=compare
    sys.exit(runner.run())
