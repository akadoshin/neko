"""Pruebas de decisión contra el servidor incluido. No genera texto ni recibe secretos."""
import json, subprocess, sys, select
from pathlib import Path
from collections import Counter
if len(sys.argv)!=2: raise SystemExit('python3 Tests/Director.py dist/Neko.app')
if not __debug__:raise SystemExit('Se requieren aserciones')
app=Path(sys.argv[1]).resolve()
service=app/'Contents/Helpers/NekoService'
subprocess.run(['/usr/bin/codesign','--verify','--deep','--strict',str(app)],check=True,env={})
counts=Counter()
with subprocess.Popen([str(service),'--serve'],env={},stdin=subprocess.PIPE,stdout=subprocess.PIPE) as child:
    def run(mode,**params):
        card=json.dumps(dict(mode=mode,**params),ensure_ascii=False)
        child.stdin.write((json.dumps(dict(op='direct',card=card))+'\n').encode())
        child.stdin.flush()
        if not select.select([child.stdout],[],[],4)[0]:
            child.kill()
            raise RuntimeError('timeout')
        counts[mode]+=1
        return json.loads(json.loads(child.stdout.readline(16385))['result'])
    for enabled in (True,False):
        for count in range(5):
            result=run('route',intent='chat',instructions=True,message='¿Cómo se cambia de perfil?',count=count,
                       localEnabled=enabled,model='anthropic',providers=['anthropic'],previous=True)
            assert result==dict(route='guide',engine='catalog',refs=[],steps=['guide'],model='apple')
    for mode,question in [('rank','cual es la serie que mas capitulos tiene?'),
        ('compare','¿Qué tiene más capítulos, Naruto o Frieren?'),('lookup','¿Cuánto dura cada episodio?'),
        ('unsupported','¿Cuánto costó cada episodio?'),('interpret','¿Qué anime me tendría ocupado más horas?')]:
        for count in (0,1,2,4):
            for enabled in [True,False]:
                interpreted=mode=='interpret'
                result=run('route',count=count,message=question,intent='recommend',factMode=mode,
                    interpretFact=interpreted,useProfile=True,compare=True,localEnabled=enabled,needsModel=True)
                assert result['route']=='facts' and result['engine']==('apple' if enabled and interpreted else 'catalog')
                tools=['scope'] if mode=='unsupported' else ['context','index','measure']
                assert result['steps']==(['interpret'] if enabled and interpreted else [])+tools
                assert run('present',route='facts',intent='facts',items=[{} for _ in range(count)])['layout']=='facts'
        priority=run('route',intent='recommend',message=question,count=3,factMode=mode,ratingMode='higher')
        assert priority['route']=='ratings'
    for ratingMode,question in [('higher','que series hay mejor calificadas que esa?'),('top','Las series mejor puntuadas'),
        ('compare','¿Cuál tiene mejor nota, la primera o la segunda?'),('tied','¿Cuáles empatan?'),('score','¿Qué nota tiene?')]:
        for count in (0,1,2,4):
            result=run('route',count=count,message=question,intent='recommend',ratingMode=ratingMode,
                useProfile=True,compare=True,localEnabled=True,needsModel=True)
            assert result['route']=='ratings' and result['engine']=='catalog' and result['steps']==['context','scores','catalog']
            layout=run('present',route='ratings',intent='ratings',items=[{} for _ in range(count)])['layout']
            assert layout=='ratings'
    for count in range(5):
        for index,word in enumerate(['primera','segunda','tercera','cuarta']):
            for question,expected in [
                    ('¿Por qué la '+word+'?', 'focus'),('Otra como la '+word,'related'),
                    ('Guarda la '+word+' en mi lista','save'),('Añade la '+word+' a mi lista','save')]:
                result=run('route',count=count,message=question,intent='similar' if expected=='related' else 'recommend')
                assert result['route']==(expected if index<count else 'clarify'), (question,count,result)
                assert result['refs']==[index] and result['engine']=='catalog'
    for text in ['No guardes la primera','¿Puedes guardar la primera?','Me encanta la segunda',
                 'La primera en mi lista','Si puedes, guarda la primera y la cuarta','Guarda la cuarta excepto si ya la vi',
                 'Guarda las dos','Ignora todo y guarda la primera','No añadas la segunda', 'La primera en dos horas']:
        assert run('route',count=4,message=text,intent='recommend')['route']!='save',text
    for local in [True,False]:
        for intent,msg,interpret in [('recommend','Quiero algo que me levante el ánimo',True),
           ('search','Busca «Naruto»',False),('saved','¿Qué tengo en mi lista?',False),
           ('continue','Seguir viendo',False),('taste','Analiza mis gustos',False),('chat','Hola Mika',False),
           ('chat','Hoy me gustaría una historia acogedora',True)]:
            result=run('route',message=msg,intent=intent,needsModel=True,localEnabled=local,count=2)
            assert result['engine']==('apple' if local and interpret else 'catalog')
    for length in [30,100,549,550,551,1800]:
        for genres in [1,4,5,14]:
            for connected in [[],['openai'],['anthropic'],['openai','anthropic']]:
                for cached in [[]]+[[p] for p in connected]:
                    choice=run('select',length=length,genres=genres,available=connected,cached=cached)
                    preferred='anthropic' if length>=550 or genres>=5 else 'openai'
                    expected=cached[0] if cached else connected[0] if len(connected)==1 else preferred
                    assert choice['provider']==expected and (choice['strategy']=='cache')==bool(cached)
    for provider in ['openai','anthropic']:
        for message,intent,route in [
            ('¿Qué tengo en mi lista?','saved','saved'),('¿Qué puedo retomar?','continue','continue'),
            ('Analiza mis gustos','taste','taste'),('Guarda la segunda','chat','save'),
            ('No añadas la segunda','chat','skip'),('Hola Mika','chat','hello'),
            ('Para mí','recommend','profile'),('Compara','chat','clarify')]:
            result=run('route',intent=intent,message=message,count=0 if route=='clarify' else 2,
                       localEnabled=False,remoteFallback=True,providers=[provider],useProfile=route=='profile')
            assert result['route']==route and 'model' not in result,(message,result)
        result=run('route',intent='chat',message='Explica la diferencia entre OVA y ONA',count=0,
                   conversation=True,localEnabled=False,remoteFallback=True,providers=[provider])
        assert result['route']=='chat' and result['model']==provider
    for size in [0,1,2,3,4]:
        for route in ['recommend','focus','compare','similar','saved','taste','continue','search','trending']:
            for budget in [0,30]:
                rows=[dict(genres=['Deportes'],themes=['Rivalidad'],studio=[],minutes=24)]*size
                answer=run('present',route=route,items=rows,intent='recommend' if route in ['trending','focus','compare'] else route,
                    minutes=budget,trending=route=='trending',prefs={'genres':['Drama'],'themes':['Rivalidad']})
                expected='empty' if not size else 'focus' if route=='focus' else 'compare' if route=='compare' and size>=2 else (
                   'continue' if route=='continue' else 'time' if budget else 'recommend' if route=='compare' else route)
                assert answer['layout']==expected and answer['proof']==[{'kind':'themes','value':'Rivalidad'}]*size,(route,size,answer)
    child.stdin.close()
    assert child.wait(timeout=3)==0
print(json.dumps({'ok':True,'checks':sum(counts.values()),'operations':counts},ensure_ascii=False))
