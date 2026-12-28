"""Verify real interactions in a temporary copy with an isolated preferences domain."""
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
    p.add_argument('--live',action='append',choices=['status','both','compact','chat','routing','clues','holdout','recap'],
        help='status only checks quota. holdout submits four public questions. Other options may consume analyses. Repeat --live to reuse the build.')
    p.add_argument('--shots',type=Path)
    opt=p.parse_args()
    modes=list(dict.fromkeys(opt.live or ['preflight']))
    # The isolated installation uses guest access without developer secrets.
    base={k:os.environ[k] for k in ('PATH','HOME','TMPDIR','LANG','LC_ALL','USER','LOGNAME','DEVELOPER_DIR','SDKROOT') if k in os.environ}
    with tempfile.TemporaryDirectory(prefix='neko-ui.') as tmp:
        work=Path(tmp)/'src'
        shutil.copytree(pkg,work,ignore=shutil.ignore_patterns('dist','dist-pruebas','.git','*.app','node_modules','.env*','shots'))
        (work/'Sources/App.swift').unlink()
        shutil.copy2(root/'Runner.swift',work/'Sources/App.swift')
        ident='local.neko.audit.ui.'+uuid.uuid4().hex
        for cmd in (['plutil','-replace','CFBundleIdentifier','-string',ident,'Info.plist'],
                    ['plutil','-replace','LSUIElement','-bool','YES','Info.plist'],
                    ['./build.command',tmp+'/app']):
            r=subprocess.run(cmd,env=base,cwd=work,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,timeout=420)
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
        if 'SecondOpinion.managed' not in (work/'Sources/Browser.swift').read_text():
            fail('managed_route_missing')
        failed=False
        for mode in modes:
            target=shots/mode if len(modes)>1 else shots
            target.mkdir(exist_ok=True)
            print(json.dumps({'mode':mode,'status':'starting','helper':True}),flush=True)
            r=subprocess.run([str(binary),mode,str(target)],env=base,cwd=tmp,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=380 if mode=="holdout" else 225)
            result=None
            for line in r.stdout.splitlines():
                if not line.startswith(b'UI_RESULT '):continue
                result=json.loads(line[10:])
                print(json.dumps(result,ensure_ascii=False),flush=True)
            if not result:fail('app')
            if r.returncode or not result.get('ok') or result.get('stage')!='complete':
                failed=True
        return int(failed)
if __name__=='__main__':
    try:sys.exit(run())
    except subprocess.TimeoutExpired:fail('timeout')
    except Exception:fail('launcher')
