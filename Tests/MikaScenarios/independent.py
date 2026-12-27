"""Contrasta los resultados de medidas.json con el índice de la aplicación.

Desde la raíz de Neko usa python3 -B Tests/MikaScenarios/independent.py
seguido de una o más rutas a archivos report.jsonl de la misma ejecución.
La opción --partial permite revisar un lote todavía en curso. Los demás
conjuntos se ignoran. El contrato de intención y vista se valida por separado
en contracts.py. Aquí se reconstruyen los datos de cada consulta en Python
sin ejecutar el analizador de la aplicación ni sus consultas de clasificación.
"""
import argparse
import json
import re
import sqlite3
import sys
import unicodedata
from collections import Counter, defaultdict
from contextlib import closing
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATABASE = HERE.parents[1] / 'Resources' / 'NekoIndex.sqlite'
CASES = HERE / 'sets' / 'medidas.json'


def fold(s):
    return re.sub('[^a-z0-9]', '', unicodedata.normalize('NFD', s.lower()))


def db_rows(database):
    uri = database.resolve().as_uri() + '?immutable=1&mode=ro'
    rows = []
    with closing(sqlite3.connect(uri, uri=True)) as db:
        db.row_factory = sqlite3.Row
        stamp = db.execute("SELECT value FROM meta WHERE name='date'").fetchone()[0]
        for item in db.execute('SELECT f.*, c.json FROM facts f JOIN cards c USING(id)'):
            record = dict(item)
            record['title'] = json.loads(record.pop('json'))['title']
            record['year'] = record['yr']
            episodes = 1 if record['kind'] == 'MOVIE' else record['episodes']
            record['totalMinutes'] = episodes * record['minutes']
            rows.append(record)
    return stamp, rows


def rank(rows, facts):
    metric = facts['metric']
    genres = {fold(g) for g in facts['genres']}
    studio = fold(facts.get('studio', ''))

    def eligible(row):
        if not row['poster'] or not (row['mal'] or row['ani']) or row['links'] < 2:
            return False
        is_series = row['kind'] == 'TV' or (row['kind'] == 'ONA' and row['episodes'] > 1)
        if facts['format'] == 'series' and not is_series:
            return False
        if facts['format'] == 'movie' and row['kind'] != 'MOVIE':
            return False
        if facts['origin'] != 'all' and facts['origin'] != row['origin']:
            return False
        if any(facts.get(k) and row[k] != facts[k] for k in ('season', 'status', 'year')):
            return False
        if studio and studio not in row['studios']:
            return False
        if genres and not genres.issubset(row['genres'].split('|')):
            return False
        n = row[metric]
        return n > 0 and facts.get('min', 0) <= n <= facts.get('max', float('inf'))

    sign = 1 if facts['direction'] == 'asc' else -1
    return sorted(filter(eligible, rows), key=lambda row: (sign * row[metric], -row['links'], row['id']))


def same_edition(record, card, metric, value):
    if record[metric] != value:
        return False
    if card.get('year') and str(record['year']) != str(card['year']):
        return False
    if card.get('runtime') and str(record['minutes']) + ' min' != card['runtime']:
        return False
    if card.get('source') == 'index' and card['slug'] != 'ref-' + str(record['id']):
        return False
    return True


def audit(logs, partial=False, database=DATABASE):
    cases = {q['id']: q for q in json.loads(CASES.read_text(encoding='utf-8'))}
    stamp, rows = db_rows(database)
    byname = defaultdict(list)
    for row in rows:
        byname[row['title']].append(row)
    good = Counter()
    failed = []
    seen = set()
    for file in logs:
        with Path(file).open(encoding='utf-8') as stream:
            for line in stream:
                turn = json.loads(line)
                key = turn.get('id')
                if key not in cases:
                    continue
                if key in seen:
                    failed.append(key + '.duplicate')
                    continue
                seen.add(key)
                case = cases[key]
                if turn['question'] != case['q']:
                    failed.append(key + '.question')
                facts = turn.get('facts')
                if not case.get('values'):
                    if facts or turn['details'] or turn['values']:
                        failed.append(key + '.unexpected')
                    else:
                        good['withoutCards'] += 1
                    continue
                if not facts or not turn['details']:
                    failed.append(key + '.missingData')
                    continue
                if facts['date'] != stamp:
                    failed.append(key + '.indexDate')
                if turn['values'] != case['values'] or len(turn['details']) != len(case['values']):
                    failed.append(key + '.expectedValues')
                for i, (item, value) in enumerate(zip(turn['details'], turn['values'])):
                    choices = byname.get(item['title'], [])
                    if any(same_edition(r, item, facts['metric'], value) for r in choices):
                        good['cards'] += 1
                    else:
                        failed.append(f'{key}.card{i}.metadata')
                if case['view'] == 'ranking':
                    leaders = rank(rows, facts)
                    if facts['mode'] != 'rank' or len(leaders) != facts['checked']:
                        failed.append(key + '.coverage')
                    elif [r['title'] for r in leaders[:4]] != turn['titles']:
                        failed.append(key + '.leaders')
                    else:
                        good['rankings'] += 1
                if case['view'] == 'pace':
                    n = facts.get('byDay', 0)
                    days = (turn['values'][0] + n - 1) // n if n > 0 and turn['values'] else 0
                    if days and re.search(rf'\b{days} días?\b', turn['body']):
                        good['pace'] += 1
                    else:
                        failed.append(key + '.pace')
    if not partial:
        failed.extend(k + '.missing' for k in cases if k not in seen)
    if not seen:
        failed.append('empty')
    return dict(questions=len(seen), indexDate=stamp, matches=good, failed=failed)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('logs', type=Path, nargs='+')
    parser.add_argument('--partial', action='store_true')
    result = audit(**vars(parser.parse_args()))
    print(json.dumps(result, ensure_ascii=False))
    sys.exit(bool(result['failed']))
