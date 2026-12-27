"""Genera el índice de búsqueda multilingüe. Ver Multilingual.md."""
import argparse
from collections import Counter
import csv
from hashlib import sha256
from html import unescape
import json
from pathlib import Path
import re
import string
import struct
import sys

import numpy as np
from safetensors.numpy import load_file
from tokenizers import Tokenizer

sys.dont_write_bytecode = True
import StoryTerms as terms

MODEL = '14b5eb39cb4ce5666da8ad1f3dc6be4346e9b2d601c073302fa0a31bf7943397'
TOKENIZER = '19f1909063da3cfe3bd83a782381f040dccea475f4816de11116444a73e1b6a1'
SPANISH = 'dcff3ad4316192f4dc4ff7d26e637c6ff314ef1ca0f3f720c5649018a71056c0'
DIM = 256


def verify(path, expected):
    check = sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1 << 20), b''):
            check.update(chunk)
    if check.hexdigest() != expected:
        raise ValueError('Entrada distinta de la revisión fijada en Multilingual.md: ' + path.name)


def spanish_ids(tokenizer, path):
    # Se seleccionan piezas del vocabulario del modelo con una muestra
    # lingüística general, sin preguntas de prueba ni historiales de Neko.
    with path.open(encoding='utf-8') as f:
        words = [line.split()[0] for line in f if re.fullmatch('[a-záéíóúüñ]+ [0-9]+', line.strip())]
    batches = [' '.join(words[i:i+40]) for i in range(0, len(words), 40)]
    counts = Counter(i for row in tokenizer.encode_batch_fast(batches, add_special_tokens=False)
                     for i in row.ids if i > 1)
    for char in '▁áéíóúüñ¿¡’—' + string.ascii_letters + string.digits + string.punctuation:
        ident = tokenizer.token_to_id(char)
        if ident is not None:
            counts[ident] = len(words) * 100
    return sorted(i for i, _ in counts.most_common(34500))


def documents(source):
    # La misma selección de MAL, año, medio, clasificación y contenido que
    # el índice de términos. Se rehace la selección a partir del CSV fijado.
    date, eligible = terms.project(source)
    _, lookup = terms.editions()
    tagged = (terms.ROOT/'Resources/story-tags.js').read_text(encoding='utf-8')
    labels = {i: ' '.join(t) for i, *_, t in json.loads(tagged.split('=>', 1)[1])}
    allowed = {rid for rid, _ in eligible}
    result = []
    with source.open('r', encoding='utf-8-sig', newline='') as f:
        for row in csv.DictReader(f):
            rid = lookup.get(terms.identity(row))
            if rid not in allowed or row['Rating'] not in terms.RATINGS:
                continue
            summary = terms.CREDIT.sub(' ', unescape(row['Synopsis']))
            summary = terms.NOISE.sub(' ', terms.LINK.sub(' ', summary))
            summary = terms.tags.SENSITIVE.sub(' ', summary.lower())
            summary = ' '.join(w for w in summary.split() if w.strip(string.punctuation) not in terms.OMIT)
            if len(summary) >= 65:
                result.append((rid, summary, labels[rid]))
    if not result or len(result) != len(set(r[0] for r in result)):
        raise ValueError('No hay una única descripción por edición')
    return int(date.replace('-', '')), sorted(result)


def embed(tokenizer, weights, sentences):
    result = []
    for start in range(0, len(sentences), 192):
        pieces = tokenizer.encode_batch_fast(sentences[start:start+192], add_special_tokens=False)
        for entry in pieces:
            ids = np.array(entry.ids, np.int32)
            values = weights[ids[ids > 1]].sum(axis=0)
            length = np.sqrt(np.sum(values * values))
            if not np.isfinite(length) or length <= 0:
                raise ValueError('Vector de texto no válido')
            result.append(values / length)
    return np.array(result)


def quantize(row):
    scale = np.max(np.abs(row)) / np.float32(127)
    if not np.isfinite(scale) or scale <= 0:
        raise ValueError('Escala de cuantización no válida')
    return scale, np.rint(row/scale).astype('int8').tobytes()


def generate(model, tokenizer_path, spanish, csv_path):
    verify(model, MODEL)
    verify(tokenizer_path, TOKENIZER)
    verify(spanish, SPANISH)
    date, docs = documents(csv_path)
    tokenizer = Tokenizer.from_file(str(tokenizer_path))
    vocab = json.loads(tokenizer_path.read_bytes())['model']['vocab']
    weights = load_file(str(model))['embeddings']
    if weights.shape != (len(vocab), DIM):
        raise ValueError('Dimensiones incompatibles')
    pieces = spanish_ids(tokenizer, spanish)
    synopsis = embed(tokenizer, weights, [s for _, s, _ in docs])
    labels = embed(tokenizer, weights, [s for _, _, s in docs])
    matrix = synopsis + np.float32(.35) * labels
    header = struct.pack('<8s4I', b'NEKOMUL1', date, DIM, len(pieces), len(docs))
    output = bytearray(header)
    for i in pieces:
        word, p = vocab[i]
        code = word.encode('utf-8')
        scale, vector = quantize(weights[i])
        if not 1 <= len(code) <= 64:
            raise ValueError('Longitud de fragmento fuera del formato')
        output.extend(struct.pack('<Bff', len(code), p, scale))
        output.extend(code)
        output.extend(vector)
    for (rid, _, _), values in zip(docs, matrix):
        scale, vector = quantize(values)
        output.extend(struct.pack('<If', rid, scale))
        output.extend(vector)
    print(date, len(pieces), 'subpalabras,', len(docs), 'obras,', len(output), 'bytes')
    return output


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('model', 'tokenizer', 'spanish', 'csv'):
        parser.add_argument(name, type=Path)
    parser.add_argument('target', type=Path, nargs='?', default=terms.ROOT/'Resources/NekoMulti.bin')
    args = parser.parse_args()
    args.target.write_bytes(generate(args.model, args.tokenizer, args.spanish, args.csv))
