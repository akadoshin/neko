"""Pruebas numéricas por propiedades contra el ejecutable firmado. No se usan modelos."""
from pathlib import Path
from collections import Counter
import json, subprocess, sys, select

if not __debug__ or len(sys.argv)!=2: raise SystemExit('python3 Tests/Consensus.py /ruta/Neko.app')
app=Path(sys.argv[1]).resolve()
subprocess.run(['/usr/bin/codesign','--verify','--deep','--strict',str(app)],env={},check=True)
keys=['ani','mal','imdb','jk','tio']
counts=Counter()
with subprocess.Popen([str(app/'Contents/Helpers/NekoService'),'--serve'],env={},
                      stdin=subprocess.PIPE,stdout=subprocess.PIPE) as p:
    def run(action, rows, anchors, basis=(), valid=True, **kw):
        counts[action]+=1
        req=dict(mode='consensus',action=action,basis=list(basis),anchors=anchors,rows=rows,**kw)
        payload=json.dumps(req,separators=(',',':'))
        p.stdin.write((json.dumps(dict(op='direct',card=payload))+'\n').encode())
        p.stdin.flush()
        if not select.select([p.stdout],[],[],3)[0]:
            p.kill()
            raise TimeoutError(action)
        packet=json.loads(p.stdout.readline(16385))
        if not valid:
            assert 'error' in packet,packet
            return
        result=json.loads(packet['result'])
        assert all(k in keys for k in result['basis'])
        return result
    def row(mask,n=850,fit=0,votes=100):
        return [n+i if mask>>i & 1 else 0 for i in range(5)]+[fit,votes]
    def means(r,basis):
        total=sum(abs(r[keys.index(k)]) for k in basis)
        return (total+len(basis)//2)//len(basis)
    for a in range(32):
        for b in range(32):
            available=[k for i,k in enumerate(keys) if a&b&(1<<i)]
            x=row(a)
            y=row(b,851)
            checked=run('compare',[x,y],2)
            assert checked['basis']==available
            result=run('higher',[x,y],1)
            assert result['basis']==available,(a,b,result)
            if not available:
                assert not result['rows'] and not checked['rows']
                continue
            assert result['rows']==[[1,means(y,available)]]
            assert result['pivot']==means(x,available)
            assert checked['rows']==[[1,means(y,available)],[0,means(x,available)]]
            tied=run('tied',[x,row(b)],1,available)
            assert tied['tied']==len(tied['rows'])==1
    x=[900,924,-890,-924,0,0,9000]
    y=[870,883,-890,-883,0,70,6000]
    for op in ['score','reviews']:
        result=run(op,[x],1)
        assert result['basis']==['ani','mal'] and result['pivot']==912
        assert not run(op,[x],1,['imdb'])['rows']
        assert run(op,[x],1,['imdb'],wholeSeries=True)['pivot']==890
        assert not run(op,[x],1,['jk'])['rows']
    assert run('compare',[x,y],2)['rows']==[[0,912],[1,877]]
    assert run('affinity',[x,y],2)['rows']==[[1,877],[0,912]]
    assert run('higher',[x,y],1,personal=True)['rows']==[]
    assert run('top',[x,y],0)['rows']==[[0,912],[1,877]]
    assert run('top',[x,y],0,personal=True)['rows']==[[1,877],[0,912]]
    assert run('top',[row(31)]+[row(3)]*95,0)['basis']==['ani','mal']
    assert len(run('top',[row(31)]*225,0)['rows'])==225
    for op,rows,n,keys_ in [('score',[x],1,['other']),('score',[x],1,['ani','ani']),
                             ('higher',[[1001,0,0,0,0,0,0]],1,[]),('score',[x[:-1]],1,[]),
                             ('compare',[x],2,[]),('top',[x]*241,0,[])]:
        run(op,rows,n,keys_,valid=False)
    p.stdin.close()
    assert p.wait(timeout=4)==0
print(json.dumps(dict(ok=True,total=sum(counts.values()),operations=counts),ensure_ascii=False))
