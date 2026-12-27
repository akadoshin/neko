"""Chrome without a user profile. A test double replaces the API before the page runs."""
from pathlib import Path
from tempfile import TemporaryDirectory
import os,re,subprocess,sys

chrome=os.environ.get('NEKO_CHROME','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
html=Path('Resources/Cast.html').read_text()
assert html.count('<script>')==1 and 'http:' not in html and 'https:' not in html
cases=Path('Tests/CastTab/cases.js').read_text()
prelude,tests=cases.split('// TESTS')
count=0
with TemporaryDirectory(prefix='neko-cast-') as t:
    for lang in ("en","es"):
        for w,h in [(1280,800),(500,844),(570,580),(980,716)]:
            fallback=w==570
            path=Path(t).resolve()/('test-%d.html'%w)
            before,after=(Path('Tests/CastTab/video.js').read_text().split('// TESTS') if w==980 else (prelude,tests))
            path.write_text(html.replace('<script>',f'<script>const noAPI={str(fallback).lower()}\n'+before+'</script><script>').replace('</body>','<script>'+after+'</script></body>'))
            args=[chrome,'--headless','--disable-extensions','--disable-background-networking',
                  '--disable-sync','--disable-component-update','--disable-domain-reliability',
                  '--proxy-server=127.0.0.1:9','--host-resolver-rules=MAP * ~NOTFOUND','--no-first-run',
                  '--no-default-browser-check','--user-data-dir='+str(path.parent/'test-profile'),
                  '--window-size=%d,%d'%(w,h),'--virtual-time-budget=4500','--dump-dom',path.as_uri()+"#"+lang]
            result=subprocess.run(args,capture_output=True,text=True,timeout=25,check=True)
            body=result.stdout
            match=re.search(r'<output id="testResult">([^<]*)</output>',body)
            report=match.group(1) if match else 'The test did not finish'
            print(lang,w,report)
            if not report.startswith('OK '):sys.exit(1)
            count+=int(report.split()[1])
print('Tests passed',count)
