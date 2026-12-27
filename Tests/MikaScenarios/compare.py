"""Compare real runs with identical text, profile and context without reusing responses."""
from pathlib import Path
import argparse
import json

from campaign import groups
from contracts import key


def collect(folder):
    rows = {}
    requests = set()
    files = None
    for group in groups:
        suite = folder / group
        build = json.loads((suite / 'build.json').read_text())
        if files is None:
            files = build
        if files != build:
            raise ValueError(f'Mixed builds in {folder}')
        specs = json.loads((suite / 'cases.json').read_text())
        summary = json.loads((suite / 'summary.json').read_text())
        turns = [r for r in map(json.loads, (suite / 'report.jsonl').read_text().splitlines()) if 'id' in r]
        if not summary['ok'] or len(specs) != len(turns):
            raise ValueError(f'Incomplete suite in {suite}')
        chain = []
        for spec, turn in zip(specs, turns):
            if not spec.get('follow'):
                chain = []
            chain.append(key(spec['q']))
            k = (turn['profile'], tuple(chain))
            request = turn.get('routing', {}).get('id')
            if not request or request in requests or k in rows:
                raise ValueError(f'Missing independent query for {spec["id"]}')
            requests.add(request)
            if turn['question'] != spec['q'] or turn['id'] != spec['id'] or not turn['ok']:
                raise ValueError(f'Invalid record for {spec["id"]}')
            rows[k] = turn
    return rows, requests, files


def compare(first, second):
    return contrast(collect(first), collect(second))


def contrast(before, after):
    a, old_requests, old = before
    b, new_requests, new = after
    if old_requests & new_requests:
        raise ValueError('Query identifier reused between runs')
    matched = [k for k in b if k in a]
    if not matched:
        raise ValueError('No comparable queries')
    measures = {
        'route': lambda t: t['route'],
        'view': lambda t: t['view'] or 'text',
        'titles': lambda t: t['titles'],
        'metrics': lambda t: t['values'],
        'scores': lambda t: t['scores'],
        'wording': lambda t: t['body'],
        'planner': lambda t: t['routing'].get('intent')
    }
    differences = {
        name: [b[k]['id'] for k in matched if extract(a[k]) != extract(b[k])]
        for name, extract in measures.items()
    }
    changed = sorted(p for p in set(old['files']) | set(new['files'])
                     if old['files'].get(p) != new['files'].get(p))
    return dict(shared=len(matched), onlyBefore=len(a) - len(matched),
                onlyAfter=len(b) - len(matched), filesChanged=changed,
                differingIDs=differences)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('before', type=Path)
    parser.add_argument('after', type=Path)
    args = parser.parse_args()
    print(json.dumps(compare(args.before, args.after), ensure_ascii=False, indent=2))
