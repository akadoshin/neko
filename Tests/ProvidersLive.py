"""Comprueba el servidor firmado de Neko con consultas reales y acotadas."""
import argparse
import json
import os
import re
import select
import subprocess
import sys
import time
from pathlib import Path

MODELS = {'openai':'gpt-5.4-nano','anthropic':'claude-haiku-5-5'}
CARD = {
    'title':'Haikyuu!!','year':2014,'type':'serie','genres':['Deportes','Comedia','Drama'],
    'summary':('Shoyo Hinata entra en el club de voleibol de la preparatoria Karasuno y encuentra allí a Tobio '
               'Kageyama, su antiguo rival. El equipo debe aprender a coordinar los saltos de Hinata con los '
               'pases de Kageyama para competir en los torneos escolares.')
}
def require(value,stage):
    if not value:
        raise SystemExit('Verificación fallida · '+stage)
def emit(**fields):
    print(json.dumps(fields,ensure_ascii=False),flush=True)
def main():
    parser=argparse.ArgumentParser(description='Envía la ficha pública de Haikyuu!! una vez por proveedor. Puede generar cargos.')
    parser.add_argument('--app',type=Path,required=True)
    parser.add_argument('--live',action='store_true',required=True)
    parser.add_argument('--provider',choices=['both',*MODELS],default='both')
    opts=parser.parse_args()
    providers=list(MODELS) if opts.provider=='both' else [opts.provider]
    app=opts.app.resolve()
    helper=app/'Contents'/'Helpers'/'NekoService'
    require(helper.is_file() and helper.resolve()==helper,'ruta del servicio')
    require(subprocess.run(['/usr/bin/codesign','--verify','--deep','--strict',str(app)],
        env={},stderr=subprocess.DEVNULL).returncode==0,'firma de la app')
    credentials={}
    for p in providers:
        name=p.upper()+'_API_KEY'
        key=os.environ.get('NEKO_'+name) or os.environ.get(name)
        require(key and re.fullmatch(r'sk-[A-Za-z0-9_-]{36,500}',key) and
            key.startswith('sk-ant-')==(p=='anthropic') and not key.startswith(('sk-ant-oat','sk-ant-admin','sk-admin-')),
            'credencial de '+p)
        credentials[p]=key
    child=subprocess.Popen([str(helper),'--serve'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,
                           stderr=subprocess.DEVNULL,env={})
    def request(op,**fields):
        data=json.dumps({'op':op,**fields},ensure_ascii=False).encode()+b'\n'
        child.stdin.write(data)
        child.stdin.flush()
        require(select.select([child.stdout],[],[],45)[0],'tiempo agotado')
        reply=child.stdout.readline(16385)
        require(reply.endswith(b'\n') and len(reply)<=16384 and
                not any(k.encode() in reply for k in credentials.values()),'transporte')
        obj=json.loads(reply)
        if 'error' in obj:
            msg=obj['error']
            if re.fullmatch('[A-Za-záéíóúñüÁÉÍÓÚÑÜ .,]{1,150}',msg):emit(error=msg)
            raise SystemExit(1)
        return obj
    def card(p):
        return json.dumps(dict(CARD,provider=p),ensure_ascii=False)
    try:
        require(request('health')=={'service':'NekoService','version':1},'inicio')
        emit(health=True)
        results={}
        for p in providers:
            require(request('lookup',card=card(p))=={'cached':False},'caché inicial')
            start=time.monotonic()
            data=json.loads(request('analyze',card=card(p),credential=credentials[p])['result'])
            elapsedMs=round(1000*(time.monotonic()-start))
            require(data['provider']==p and data['requestedModel']==MODELS[p] and
                    re.fullmatch(re.escape(MODELS[p])+r'(?:-\d{4}-?\d{2}-?\d{2})?',data['model']) and
                    data['http']==200 and data['cached'] is False,'identidad de '+p)
            require(1<=len(data['themes'])<=4 and len(set(data['themes']))==len(data['themes']) and
                    15<=len(data['line'])<=180 and data['line'] not in CARD['summary'],'lectura de '+p)
            require(all(type(data[k]) is int and data[k]>0 for k in ('tokensIn','tokensOut')),'consumo de '+p)
            identifier=data['requestID']
            require(re.fullmatch('[0-9A-Za-z_-]{10,160}',identifier),'identificador de '+p)
            results[p]=data
            emit(**{**data,'requestID':identifier[:6]+'…'+identifier[-5:]},elapsedMs=elapsedMs)
        for p in results:
            start=time.monotonic()
            hit=json.loads(request('lookup',card=card(p))['result'])
            require(hit==dict(results[p],cached=True),'mismo resultado de '+p)
            emit(provider=p,cached=True,elapsedMs=round(1000*(time.monotonic()-start),2))
        require(request('reset')=={'reset':True},'reinicio')
        for p in results:
            require(request('lookup',card=card(p))=={'cached':False},'limpieza de '+p)
        child.stdin.close()
        require(child.wait(timeout=4)==0,'cierre del servicio')
        emit(reset=True,closed=True,ok=True)
    finally:
        if child.poll() is None:
            child.kill()
            child.wait()
if __name__=='__main__':
    try:
        main()
    except Exception as e:
        sys.exit('No se pudo completar la consulta · '+type(e).__name__)

