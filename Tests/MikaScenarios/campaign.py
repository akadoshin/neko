"""Ejecuta las conversaciones de la batería completa en procesos aislados."""
from pathlib import Path
import json,sys,argparse,subprocess
from concurrent.futures import ThreadPoolExecutor
from contracts import parse,key

here=Path(__file__).resolve().parent
sets=here/'sets'
groups=['medidas','pistas','descubrir','titulos','critica','ayuda','dialogo']
legacy=['router','facts','scores','all','identify','recall']

def run(name,dest,cache):
    cmd=[sys.executable,'-B',str(here/'check.py'),'--runtime',str(cache),'--directory',str(dest/name)]
    cmd+=['--cases',str(sets/(name+'.json'))] if name in groups else ['--suite',name]
    log=dest/(name+'.log')
    with log.open('x') as out:
        code=subprocess.call(cmd,stdout=out,stderr=subprocess.STDOUT)
    print(name,'OK' if code==0 else 'Revisar '+str(log),flush=True)
    return code==0

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('folder',type=Path)
    p.add_argument('--workers',type=int,choices=range(1,6),default=3)
    p.add_argument('--regression',action='store_true')
    p.add_argument('--runtime',type=Path)
    args=p.parse_args()
    dest=args.folder.resolve()
    if dest.is_relative_to(here.parents[1]):p.error('Los resultados deben quedar fuera del proyecto')
    cases=parse([sets/(name+'.json') for name in groups])
    if len(cases)<500:raise ValueError('Se necesitan 500 preguntas distintas')
    dest.mkdir(parents=True,mode=0o700,exist_ok=False)
    cache=args.runtime or dest/'runtime'
    names=groups+(legacy if args.regression else [])
    def start(n):return run(n,dest,cache)
    passed=[]
    if not args.runtime:
        # Compilar una sola copia del entorno antes de poner en marcha el resto.
        names.remove('ayuda')
        passed.append(start('ayuda'))
    with ThreadPoolExecutor(max_workers=args.workers) as workers:
        passed.extend(workers.map(start,names))
    allcases=[json.loads((dest/name/'summary.json').read_text()) for name in groups]
    prompts={key(c['q']) for c in cases}
    logs=[[json.loads(line) for line in (dest/g/'report.jsonl').read_text().splitlines()] for g in groups]
    turns=[row for batch in logs for row in batch if 'id' in row]
    ids={row['routing'].get('id') for row in turns}
    if args.regression:
        for g in legacy:
            for line in (dest/g/'report.jsonl').read_text().splitlines():
                t=json.loads(line)
                if t.get('id') and key(t['question']) in prompts:raise ValueError('Pregunta ya auditada '+t['question'])
    ok=all(passed) and all(r['ok'] for r in allcases) and len(cases)==len(turns)==len(ids) and None not in ids
    from independent import audit
    stats=audit([dest/'medidas/report.jsonl'])
    import scores,editions
    ratings=scores.audit([dest/'critica/report.jsonl'])
    artwork=editions.audit(dest/'pistas/report.jsonl')
    ok=ok and not any(r['failed'] for r in (stats,ratings,artwork))
    fingerprints=[json.loads((dest/g/'build.json').read_text()) for g in groups+(legacy if args.regression else [])]
    if any(m!=fingerprints[0] for m in fingerprints):raise ValueError('Versiones diferentes en una misma ejecución')
    summary=dict(ok=ok,turns=len(turns),topics=len({s['topic'] for s in cases}),models=len(ids),
                 followups=sum(bool(s.get('follow')) for s in cases),sqlite=stats,ratings=ratings,editions=artwork,
                 declined=[t['id'] for t in turns if t['routing'].get('status')=='declined'],
                 failures={n:r['audit']['failures'] for n,r in zip(groups,allcases) if not r['ok']})
    print(json.dumps(summary,ensure_ascii=False))
    (dest/'campaign.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2))
    return int(not ok)

if __name__=='__main__':sys.exit(main())
