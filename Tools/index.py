"""Crea el índice público reproducible sin leer perfiles ni consultar catálogos de vídeo."""
import argparse, collections, datetime, json, pathlib, re, sqlite3, unicodedata

GENRES={
'Acción':'action','Aventura':'adventure','Comedia':'comedy','Romance':'romance',
'Fantasía':'fantasy','Drama':'drama','Ciencia ficción':'science fiction|sci fi|sci-fi|science-fiction',
'Misterio':'mystery','Deportes':'sports|sport','Terror':'horror','Sobrenatural':'supernatural',
'Recuentos de la vida':'slice of life','Suspenso':'thriller|suspense','Música':'music'}
THEMES={
'Amistad':'friendship|childhood friends|friends','Familia':'family|family life|siblings|found family|family values',
'Rivalidad':'rivalry|rivals','Superación':'coming of age|training|self improvement',
'Vida escolar':'school|school life|high school|school club','Viajes en el tiempo':'time travel|time loop|time manipulation',
'Otros mundos':'isekai|alternative world|reincarnation|reverse isekai','Supervivencia':'survival|struggle to survive',
'Investigación':'detective|detectives|investigation|murder mystery','Artes marciales':'martial arts|ninja|samurai',
'Magia':'magic|magical girl|mahou shoujo|witch','Robots':'mecha|robots|robot|piloted robot|robots & android',
'Espacio':'space|outer space|space travel|space colony|space battles|space opera|on spaceship',
'Mundo laboral':'workplace|office|work life','Cocina':'cooking|culinary|gourmet',
'Aventura histórica':'historical|medieval','Deportes de equipo':'team sports|volleyball|football|basketball|baseball|soccer|association football'}
MOTIFS={
'viajar al pasado y cambiar el futuro':'time travel','un día que se repite en un bucle temporal':'time loop',
'tranquilidad y descanso para relajarse':'iyashikei|iyashi-kei','vida cotidiana y costumbres':'slice of life',
'humor absurdo y parodia':'parody|slapstick|absurdist humour','primer amor':'first love','triángulo amoroso':'love triangle',
'amor y humor en una comedia romántica':'romantic comedy','amistades de la infancia':'childhood friends',
'hermanos y hermanas':'siblings','deporte y trabajo en equipo':'teamwork','fútbol':'soccer|football|association football',
'baloncesto':'basketball','béisbol':'baseball','voleibol':'volleyball','carreras de autos':'car racing|racing',
'crímenes y detectives':'crime|detective','policía':'police','espías':'espionage|spy|spies',
'terror psicológico':'psychological horror','mente y psicología':'psychological','fantasmas':'ghost|ghosts|ghost stories',
'mundo postapocalíptico y ruinas':'post-apocalyptic|post apocalypse|post-apocalypse','zombis':'zombie|zombies',
'vampiros':'vampire|vampires','demonios':'demon|demons','dragones':'dragon|dragons',
'brujas':'witch|witches','paisaje rural y campo':'countryside|rural|rural setting',
'guerras y ejércitos':'war|military','reencarnación en otra vida':'reincarnation','mundos virtuales de videojuegos':'virtual reality|video games|video game',
'máquinas y robots gigantes':'mecha','futuro cyberpunk y tecnología':'cyberpunk','inteligencia artificial':'artificial intelligence',
'viajes espaciales en naves':'space travel|spaceship|on spaceship','aventura en alta mar':'pirate|pirates|sea',
'bandas y conciertos':'band|rock music|rock band','cantar y bailar':'idol|idols','músicos y piano':'piano|classical music',
'viajes y exploración':'travelling|travel|journey','escuela de magia':'magic school|magic academy',
'animales':'animals|animal protagonists','gatos':'cat|cats','perros':'dog|dogs','naturaleza':'nature',
'poderes y superhéroes':'super power|superhero|superheroes','ninjas':'ninja|ninjas','samuráis y espadas':'samurai|swordplay',
'drama triste y tragedia':'tragedy','venganza':'revenge','cocinar y preparar comida':'cooking','desastres naturales':'natural disaster'}
EXCLUDE=re.compile(r'\b(?:adult audience only|hentai\w*|explicit sex|ecchi|erotic\w*|nsfw|porn\w*|xxx|18\+|r-18)\b',re.I)
def clean(value):
    return ' '.join(''.join(ch for ch in value if unicodedata.category(ch)[0]!='C').split()).strip()
def key(value):
    return ''.join(c for c in unicodedata.normalize('NFKD',value.lower()) if c.isalnum())
def safe(value):
    return 1<=len(value)<=160 and not (re.search(r'http|www\.|[<>@]|sk-[a-z0-9_-]{10}',value,re.I) or EXCLUDE.search(value))

# Los campos externos sólo viven en la proyección descriptiva. No entran en
# el índice de relevancia, en el vocabulario ni en el cálculo de vectores.
POSTER=re.compile(r'https://(?:cdn\.myanimelist\.net/images/anime/[1-9]\d{0,8}/[1-9]\d{0,10}\.jpg|s4\.anilist\.co/file/anilistcdn/media/anime/cover/(?:small|medium|large)/(?!default\.)[A-Za-z0-9_-]{1,64}\.(?:jpg|png))')
SOURCE=re.compile(r'https://(anilist\.co|myanimelist\.net)/anime/([1-9]\d{0,6})/?')

def fact_row(i,row,card):
    refs=row['sources']
    ids={m.group(1):int(m.group(2)) for ref in refs if (m:=SOURCE.fullmatch(ref))}
    hosts=set(m.group(1) for ref in refs if (m:=re.match('https://([^/]+)/',ref)))
    tags=set(row['tags'])
    jp='japanese production' in tags
    cn=not tags.isdisjoint({'chinese animation','chinese production'})
    picture=row.get('picture','')
    count=row.get('episodes') or 0
    return dict(id=i,primary_name=key(card['title']),yr=card['year'],kind=card['type'],
                episodes=count if type(count) is int and 1<=count<=100000 else 0,
                status=row['status'].lower(),season=row['animeSeason']['season'].lower(),
                origin='unknown' if jp==cn else 'jp' if jp else 'cn',
                links=len(hosts),mal=ids.get('myanimelist.net',0),ani=ids.get('anilist.co',0),
                multi=int('multi-segment episodes' in tags),poster=picture if POSTER.fullmatch(picture) else '',
                genres='|'+'|'.join(map(key,card['genres']))+'|',studios='|'.join(map(key,card['studios'])),
                minutes=card['minutes'],conflict=0)

def insert_facts(db,facts):
    # Un registro aislado puede llamar "terminada" a una serie en emisión.
    # Evitar sumar capítulos de espejos. Año y formato forman parte de la edición.
    # Identificadores distintos de una misma fuente impiden fusionar dos obras.
    def priority(r):
        return (int(bool(r['mal']))+int(bool(r['ani'])),r['links'],bool(r['poster']),bool(r['episodes']),-r['id'])
    canonical=[]
    by_name=collections.defaultdict(list)
    by_id={}
    for r in sorted(facts,key=priority,reverse=True):
        identity=(r['primary_name'],r['yr'],r['kind'])
        ids=[(k,r[k]) for k in ('mal','ani') if r[k]]
        match=next((by_id[val] for val in ids if val in by_id),None)
        if not match and r['yr'] and identity[0]:
            match=next((prev for prev in by_name[identity] if all(not prev[k] or prev[k]==v for k,v in ids)),None)
        if match:
            if (match['episodes'] and r['episodes'] and match['episodes']!=r['episodes'] or
                    {match['status'],r['status']}=={'finished','ongoing'}):
                match['conflict']=1
            continue
        canonical.append(r)
        by_name[identity].append(r)
        for val in ids:by_id[val]=r
    db.executemany("""
    INSERT INTO facts(id,primary_name,yr,kind,episodes,status,season,origin,links,mal,ani,
                      multi,poster,genres,studios,minutes,conflict)
    VALUES(:id,:primary_name,:yr,:kind,:episodes,:status,:season,:origin,:links,:mal,:ani,
           :multi,:poster,:genres,:studios,:minutes,:conflict)""",canonical)
    db.execute('CREATE INDEX by_count ON facts(origin,episodes DESC,links DESC,id)')
    db.execute('CREATE INDEX by_year ON facts(origin,yr,links DESC,id)')


def write(source,target):
    if target.exists():raise ValueError('Se requiere un destino nuevo.')
    db=sqlite3.connect(target)
    db.executescript("""
    PRAGMA user_version=1;
    CREATE TABLE meta(name TEXT PRIMARY KEY,value TEXT NOT NULL) WITHOUT ROWID;
    CREATE TABLE cards(id INTEGER PRIMARY KEY, json TEXT NOT NULL, flavor INTEGER, kind TEXT, minutes INTEGER, yr INTEGER, quality REAL);
    CREATE TABLE names(term TEXT,id INTEGER,PRIMARY KEY(term,id)) WITHOUT ROWID;
    CREATE VIRTUAL TABLE words USING fts5(title,aliases,topics,content='',tokenize='unicode61 remove_diacritics 2');
    CREATE TABLE facts(id INTEGER PRIMARY KEY REFERENCES cards(id),primary_name TEXT,yr INTEGER,
        kind TEXT,episodes INTEGER,status TEXT,season TEXT,origin TEXT,links INTEGER,mal INTEGER,
        ani INTEGER,multi INTEGER,poster TEXT,genres TEXT,studios TEXT,minutes INTEGER,conflict INTEGER);
    CREATE TABLE concepts(id INTEGER PRIMARY KEY,caption TEXT UNIQUE,vec BLOB);
    """)
    catalog=json.loads(source.read_bytes())
    stamp=catalog['lastUpdate']
    assert 'ODbL' in catalog['license']['name'] and datetime.date.fromisoformat(stamp)
    facts=[]
    concepts={}
    mapping=collections.defaultdict(list)
    for i,d in enumerate([GENRES,THEMES,MOTIFS]):
        for label,keys in d.items():
            for k in keys.split('|'):mapping[k].append((i,label))
    for row in catalog['data']:
        title=clean(row['title'])
        tags=set(row['tags'])
        if not safe(title) or 'sex' in tags or any(EXCLUDE.search(tag) for tag in tags) or row['status']=='UPCOMING':continue
        year=row['animeSeason'].get('year') or 0
        kind=row['type']
        if year>int(stamp[:4]) or kind=='UNKNOWN':continue
        aliases=[]
        seen=set([key(title)])
        for alias in row.get('synonyms',[]):
            t=clean(alias)
            if safe(t) and len(key(t))>1 and key(t) not in seen:
                aliases.append(t)
                seen.add(key(t))
            if len(aliases)==96:break
        fields=[set(),set(),set()]
        for tag in tags:
            for index,label in mapping[tag]:fields[index].add(label)
        genres,themes,motifs=map(sorted,fields)
        caption=', '.join(motifs+themes+genres)
        vectorID=0
        if caption:
            if caption not in concepts:
                concepts[caption]=db.execute('INSERT INTO concepts(caption) VALUES(?)',(caption,)).lastrowid
            vectorID=concepts[caption]
        duration=row.get('duration') or {}
        minutes=round(duration.get('value',0)/60) if duration.get('unit')=='SECONDS' else 0
        if not 1<=minutes<=720:minutes=0
        studios=[s for s in row.get('studios',[]) if safe(s)][:2]
        pop=(row.get('score') or {}).get('median') or 0
        # Prior suave para el desempate en recuperación. No es una valoración para mostrar.
        quality=.48*min(9,max(0,pop)) + .36*min(10,len(row['sources'])) + (1 if kind in ('TV','MOVIE') else 0)
        quality+=.3 if minutes>=12 else 0
        if 'sequel' in tags:quality-=.65
        card=dict(title=title,aliases=aliases[:24],year=year,type=kind,genres=genres,themes=themes,minutes=minutes,studios=studios)
        i=db.execute('INSERT INTO cards(json,flavor,kind,minutes,yr,quality) VALUES(?,?,?,?,?,?)',
            (json.dumps(card,ensure_ascii=False,separators=(',',':')),vectorID,kind,minutes,year,quality)).lastrowid
        if kind in ('TV','ONA','MOVIE'):
            facts.append(fact_row(i,row,card))
        db.executemany('INSERT INTO names VALUES(?,?)',((s,i) for s in sorted(seen) if s))
        db.execute('INSERT INTO words(rowid,title,aliases,topics) VALUES(?,?,?,?)',(i,title,' '.join(aliases),caption+' '+' '.join(studios)))
    insert_facts(db,facts)
    db.execute("INSERT INTO words(words) VALUES('optimize')")
    stats={'date':stamp,'records':len(catalog['data']),'license':catalog['license']['url']}
    for name,table in [('cards','cards'),('names','names'),('concepts','concepts'),('facts','facts')]:
        stats[name]=db.execute('SELECT COUNT(*) FROM '+table).fetchone()[0]
    db.executemany('INSERT INTO meta VALUES(?,?)',stats.items());db.commit()
    db.execute('VACUUM')
    print(stats)
if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source',type=pathlib.Path);parser.add_argument('target',type=pathlib.Path)
    args=parser.parse_args()
    write(args.source,args.target)
