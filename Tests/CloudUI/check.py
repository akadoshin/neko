"""Verificación del recorrido real en una copia temporal con otro dominio de preferencias."""
from pathlib import Path
import argparse, json, os, shutil, subprocess, sys, tempfile, uuid

root = Path(__file__).resolve().parent
pkg = root.parents[1]
os.umask(0o077)
def fail(stage):
    print(json.dumps({'ok':False,'stage':stage}),flush=True)
    raise SystemExit(1)
def run():
    p=argparse.ArgumentParser()
    group=p.add_mutually_exclusive_group()
    group.add_argument('--live',choices=['both','openai','anthropic','compact','chat','routing','recap'])
    group.add_argument('--manage-keys',action='store_true')
    p.add_argument('--shots',type=Path)
    p.add_argument('--accounts',action='store_true',help='Leer las cuentas configuradas de Neko sin variables de entorno. Solo con --live.')
    opt=p.parse_args()
    mode=opt.live or ('manage' if opt.manage_keys else 'preflight')
    # Nunca heredar claves al compilar ni al comprobar el panel en modo de solo cancelación.
    base={k:os.environ[k] for k in ('PATH','HOME','TMPDIR','LANG','LC_ALL','USER','LOGNAME','DEVELOPER_DIR','SDKROOT') if k in os.environ}
    launch=base.copy()
    if opt.accounts:
        if opt.live not in ['both','compact','chat','routing','recap']:fail('accounts_require_live')
        launch['NEKO_UI_ACCOUNT_CHECK']='1'
    elif opt.live or opt.manage_keys:
        for provider in ['openai','anthropic']:
            if not opt.manage_keys and opt.live not in [provider,'both','compact','chat','routing','recap']:continue
            name=provider.upper()+'_API_KEY'
            value=os.getenv('NEKO_'+name) or os.getenv(name)
            if not value:fail('missing_'+provider)
            launch['NEKO_'+name]=value
    with tempfile.TemporaryDirectory(prefix='neko-ui.') as tmp:
        work=Path(tmp)/'src'
        shutil.copytree(pkg,work,ignore=shutil.ignore_patterns('dist','dist-pruebas','.git','*.app','node_modules','.env*','shots'))
        (work/'Sources/App.swift').unlink()
        shutil.copy2(root/'Runner.swift',work/'Sources/App.swift')
        ident='local.neko.audit.ui.'+uuid.uuid4().hex
        for cmd in (['plutil','-replace','CFBundleIdentifier','-string',ident,'Info.plist'],
                    ['plutil','-replace','LSUIElement','-bool','YES','Info.plist'],
                    ['./build.command',tmp+'/app']):
            r=subprocess.run(cmd,env=base,cwd=work,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,timeout=200)
            if r.returncode:
                if not opt.live:
                    for line in r.stderr.decode(errors='replace').splitlines():
                        if ': error:' in line and 'Runner' not in line and '/App.swift' not in line and 'App.swift:' not in line:
                            continue
                        if 'error:' in line and 'App.swift:' in line:
                            print(line[:300],file=sys.stderr)
                fail('build')
        binary=Path(tmp)/'app/Neko.app/Contents/MacOS/Neko'
        shots=opt.shots.resolve() if opt.shots else Path(tmp)/'shots'
        shots.mkdir(parents=True,exist_ok=False)
        helper=binary.parent.parent/'Helpers'/'NekoService'
        if not helper.is_file() or not os.access(helper,os.X_OK):
            fail('helper_missing')
        if opt.live and 'LocalService.analyze' not in (work/'Sources/SecondOpinion.swift').read_text():
            fail('helper_route_missing')
        print(json.dumps({'mode':mode,'status':'starting','helper':True}),flush=True)
        r=subprocess.run([str(binary),mode,str(shots)],env=launch,cwd=tmp,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=225)
        lines=0
        for line in r.stdout.splitlines():
            if not line.startswith(b'UI_RESULT '):continue
            if any(v.encode() in line for k,v in launch.items() if k.endswith('_API_KEY')):fail('redacted')
            data=json.loads(line[10:])
            print(json.dumps(data,ensure_ascii=False),flush=True)
            lines+=1
        if not lines:fail('app')
        return int(r.returncode!=0 or not data.get('ok') or data.get('stage')!='complete')
if __name__=='__main__':
    try:sys.exit(run())
    except subprocess.TimeoutExpired:fail('timeout')
    except Exception:fail('launcher')
