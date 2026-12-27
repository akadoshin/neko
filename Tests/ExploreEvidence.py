"""Verify the local index snapshot without network access or profile data."""
import collections
import datetime
import json
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.dont_write_bytecode = True
sys.path.insert(0,str(ROOT / 'Tools'))
import ExploreIndex as build


class Evidence(unittest.TestCase):
    def setUp(self):
        self.path = ROOT/'Tools/ExploreEvidence.json'
        self.date = datetime.date.fromisoformat(json.loads(self.path.read_text())['asOf'])

    def test_snapshot(self):
        rows = [json.loads(line.rstrip(',')) for line in (ROOT/'Resources/explore-index.js').read_text().splitlines()
                if line.startswith('["')]
        indexed = {r[0]:r for r in rows}
        self.assertEqual(len(rows),len(indexed))
        self.assertEqual(len(rows),len({(build.catalog.key(r[1]),r[2],r[3]) for r in rows}))
        self.assertGreaterEqual(len(rows),3623)
        counting = collections.Counter(g for r in rows for g in r[4])
        self.assertEqual(set(counting),set(build.catalog.GENRES))
        details = build.checked_details(self.path,self.date)
        matched = 0
        for slug,(date,detail) in details.items():
            if slug not in indexed:
                continue
            matched += 1
            row = indexed[slug]
            self.assertEqual(row[3],date.year,slug)
            self.assertEqual(build.catalog.key(row[1]),build.catalog.key(detail['title']),slug)
            self.assertEqual(build.catalog.key(row[2]),build.catalog.key(detail['tipo']),slug)
            self.assertTrue(row[4])
            if row[8] and detail.get('episodios','').isdigit():
                self.assertEqual(row[8],int(detail['episodios']),slug)
        self.assertGreater(matched,50)

    def test_date_and_origin(self):
        data = json.loads(self.path.read_text())
        example = data['rows'][0]
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)/'test.json'
            def validate(item):
                path.write_text(json.dumps(dict(asOf=data['asOf'],rows=[item])))
                return build.checked_details(path,self.date)
            self.assertFalse(validate(dict(example,emitido='01 de enero de 2999')))
            self.assertFalse(validate(dict(example,emitido='31 de abril de 2026')))
            self.assertFalse(validate(dict(example,generos='Ecchi')))
            with self.assertRaises(ValueError):
                validate(dict(example,url='https://example.org/serie/'))

    def test_editions(self):
        self.assertEqual(build.written('Nombre 2nd Season'),build.written('Nombre Season 2'))
        self.assertNotEqual(build.written('Nombre 2nd Season'),build.written('Nombre Season 3'))
        self.assertNotEqual(build.written('Nombre 2nd Season'),build.written('Nombre'))


if __name__ == '__main__':
    unittest.main()
