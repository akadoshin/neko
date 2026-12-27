"""Proyección local de pistas de trama para NekoIndex. Ver Clues.md."""
import argparse
import collections
import json
import pathlib
import re
import sqlite3
import sys

sys.dont_write_bytecode = True
import index as catalog

# etiqueta legible : etiquetas alternativas de anime-offline-database : expresiones
# Cada fila es un único indicio, aunque aparezcan varios sinónimos en la pregunta.
# No hay asociaciones de obras o personajes concretos. El sufijo * indica una pista
# muy específica que requiere al menos una segunda pista para respaldar la hipótesis.
CLUES = r"""
alquimia:alchemy|alchemists:alquimia|alquimistas?|alkimistas?|alquimicos?|alchemists?|alchemy
hermanos:siblings|sibling yin yang|brothers:hermanas?|hermanos?|siblings?|brothers?|sisters?
homúnculos:homunculi:homunculos?|homunculi|homunculus
piedra filosofal*:philosopher's stone:piedra filosofal|philosophers? stone
prótesis:prosthesis:protesis|prosthesis|automail|(?:pierna|brazo|mano) (?:de metal|metalica?|mecanic[oa])
quimeras:chimera:quimeras?|chimeras?
experimentación humana:human experimentation:experimentos? (?:en|con) humanos|human experimentation
resurrección:necromancy:resucita[a-z]*|revivir|nigromancia|necromancy
pérdida de un ser querido:death of a loved one:perdio a su|muerte de su|muere su|murio su|lost his|lost her
libro sobrenatural*:magic book:libretas?|cuadernos?|libro (?:de la muerte|magico)|notebooks?|magic book|death book
dioses de la muerte:shinigami:dios(?:es)? de la muerte|shinigamis?|death gods?|god of death
detectives:detective|detectives|boy detective:detectives?|investigador(?:es)?|detectives privados
regreso a la infancia:trapped in the body of a child:(?:vuelve|convierte|convertido|transforma|regresa|reduce) (?:a ser |otra vez |en |a )?(?:un )?(?:nino|nina|pequeno|infancia)|cuerpo de (?:un )?nino|encoge|shrinks?|turns into a child
asesino en serie:serial killer|serial killers|serial murderer:asesin[ao]s? en serie|serial killers?
duelo intelectual:battle of wits|mind games|strategic minds|chess:ajedrez|duelo (?:mental|de inteligencia)|juegos? mentales|mind games|chess|battle of wits
crimen:crime|crime fiction|criminals:criminales?|crimen(?:es)?|crimes?|delincuentes?
policía:cops|policeman|police:policias?|police|cops?|policial
muertes:death|serial killer|serial killers|murder:muere[n]?|muerte[s]?|matan?|matar|kill[s]?|dies?|deaths?
intercambio de cuerpos:body swap|body swapping|body switch|body switching|body exchange:(?:intercambi|cambi)[a-z]* (?:de |sus |los )*cuerpos?|(?:switch|swap|exchange)[a-z]* (?:their )?bodies|body (?:swap|switch|exchange)[a-z]*|despiert[a-z]* en (?:el cuerpo|cuerpos)
cometa*:comets:cometas?|meteoritos?|comets?|meteors?
recuerdos perdidos:amnesia|memory manipulation:amnesia|(?:pierde|perdio|sin) la memoria|borra[a-z]* (?:sus |los )?recuerdos|memory loss
aldea:countryside|small town:aldeas?|pueblitos?|pueblos?|campo|rural|village|small town|countryside
piratas:pirate|pirates|space pirates:piratas?|pirates?
búsqueda de tesoros:treasure hunting:tesoros?|treasures?
cazarrecompensas:bounty hunters|bounty hunter:cazarrecompensas|caza recompensas|bounty hunters?
perseguir un sueño:following one's dream|aim for the top:suena con|sueno es|desea ser|quiere (?:ser|convertirse)|dreams? of|wants to be
titanes:titans/giants:titanes?|titans?|gigantes? que|gigantes? devora[a-z]*
devorar humanos:eating of humans|human cannibalism:(?:devoran?|comen?|tragan?|comiendose) (?:a )?(?:la |las |los )?(?:gente|humanos|personas)|eat[a-z]* (?:people|humans?)
aislamiento:isolated society|outside world:muros?|murallas?|encerrad[ao]s|walls?|sociedad aislada|outside world
superhéroes:superhero|superheroes|super hero|superheros:superheroes?|super heroes?|superhero(?:es)?
poder abrumador:almighty hero|almighty heroine:invencible|todopoderoso|imbatible|(?:un |de un )?solo (?:golpe|punetazo)|one (?:punch|hit|blow)|overpowered|invincible|demasiado (?:fuerte|poderoso)
héroes:hero of strong character|almighty hero|superhero|superheroes|heroes:heroes?|heroinas?|hero|heroine
superpoderes:super power|superpowers|special abilities:superpoderes|super poderes|poderes especiales|superpowers?|quirks?|sin poderes
espionaje:spy|secret agent|espionage:espias?|espionaje|agentes? secretos?|spy|spies|secret agents?
adopción:adoption:adopta[a-z]*|adopcion|adopt[a-z]*
poderes psíquicos:psychic powers|espers|psi-powers|psychics|esper:telepatas?|telepatia|psiquic[ao]s?|le[eoy][a-z]* (?:la |los |las )?(?:mentes?|pensamientos)|psychics?|mind reader|reads? minds?|telepath[a-z]*
asesinos:contract killer / assassin|assassins|assassin:asesin[ao]s?|sicari[ao]s?|assassins?|hitman
identidad oculta:secret identity|fake relationship:identidad secreta|identidad oculta|familia falsa|fingen ser|secret identity
orfanato:orphanage:orfanatos?|orfelinatos?|orphanages?
huérfanos:orphan|orphans:huerfan[oa]s?|orphans?
granja:agriculture|human livestock:granja|ganado|farms?
elfos:elf|elves|dark elf:elf[ao]s?|elf|elves|elfin
magia:magic|sorcery|magicians|wizards:magos?|magas?|magia|hechicer[oa]s?|hechizos?|magic|wizards?|mages?|sorcerers?
longevidad:long time span|mortality|immortality:inmortal[a-z]*|vive (?:muchos |mil |cientos de )?anos|siglos|envejec[a-z]*|immortal[a-z]*|lifespan|centuries
viajes:travel|travelling|journey:viaja[n]?|viaje[s]?|viajer[oa]s?|journey|travels?
demonios:demon|demons|demon girl|demon king|demon girls:demonios?|demoni[oa]s?|oni|demon[s]?|diablos?
maldiciones:curse|curses:maldicion(?:es)?|maldit[oa]s?|curses?|cursed
exorcismo:exorcism|exorcists:exorcistas?|exorcismos?|exorcists?
espadas:swordplay|swords & co|sword|sword fighting:espadachines?|espadas?|espadero|swords?|katana[s]?
ninjas:ninja|ninjas:ninjas?|shinobi[s]?|ninjutsu|kunoichi
samuráis:samurai|samurais:samurais?|samuray[s]?
dragones:dragon|dragons:dragones?|dragon[s]?
brujas:witch|witches:bruj[ao]s?|witch(?:es)?
espíritus:spirits|spirit realm|forest spirits|spirit world|youkai:espiritus?|yokai|youkai|spirits?
espíritus del bosque*:forest spirit|forest spirits:espiritus? (?:de un|del) bosque|forest spirits?
bosque:forest|forest spirit|forest spirits:bosques?|forests?|woods?
niños protagonistas:child protagonists|primarily child cast:nin[ao]s?|child(?:ren)?|kids?|little girls?
posada:inn|hotels and inns|hotel:posada|hotel|banos|balneario|casa de banos|bathhouse|bath house|inn
transformación:transformations|transformation|shapeshifting:transform[a-z]*|convierte[n]?|convertid[oa]s?|se vuelven|transform[a-z]*|turns? into
estudiantes:school life|high school|school|elementary school|school club:estudiantes?|colegio|instituto|escuela|secundaria|escolar(?:es)?|preparatoria|students?|school|academy
academia de magia:magic school|magic academy:(?:colegio|instituto|escuela|academia) de magia|magic (?:school|academy)
voleibol:volleyball:voleibol|voley|volley|volibol|volleyball
baloncesto:basketball:baloncesto|basquetbol|basket|basquet|basketball
fútbol:soccer|association football|football:futbol|soccer|football|futbolistas?
béisbol:baseball:beisbol|baseball
tenis:tennis:tenis|tennis
boxeo:boxing:boxeador(?:es)?|boxeo|boxing|boxers?
artes marciales:martial arts|martial-arts:artes marciales|martial arts|karate|kung fu
campeonatos:tournaments|tournament:torneos?|campeonatos?|tournaments?
ajedrez:chess:ajedrez|chess
música clásica:classical music|performing in a concert:musica clasica|classical music|conciertos?|concerts?
piano:pianist|playing piano:pianistas?|piano|pianists?
violín:playing violin|violinist:violin|violinistas?|violinists?
banda musical:musical band|band:bandas? (?:musical|de rock)|grupo musical|bands?|rock
ídolos:idol|idols:idols?|idolos?
baile:dancing|dance:baila[a-z]*|danza|danc[a-z]*
sordera:deafness:sord[ao]s?|sordera|no (?:oye|escucha)|lengua(?:je)? de senas|deaf|sign language
acoso escolar:bullying:bullying|acoso escolar|acos[a-z]*|bulli[a-z]*
control mental:mind control|brainwashing:control(?:a|ar)? (?:la |las )?mentes?|control mental|obedecen|mind control
rebelión:rebellion|rebellions:rebelion|rebelde[s]?|rebellion|rebels?
robots:robots|robot|mecha|mechas|piloted robot|giant robot:robots?|mechas?
androides:android|androids|cyborg|cyborgs:androides?|cyborgs?|androids?
inteligencia artificial:artificial intelligence:inteligencia artificial|artificial intelligence
espacio:outer space|space|space travel|space opera:espacio|espacial(?:es)?|galaxia|space|spaceships?|naves?
extraterrestres:aliens|alien|alien invasion:extraterrestres?|alienigenas?|aliens?
viajes en el tiempo:time travel|time machine|time-travel|time manipulation:viaj[a-z]* (?:en|por|a traves de) el tiempo|(?:vuelve|regresa|regresar|volver|viaja|mandar mensajes) al pasado|viaje temporal|maquina del tiempo|time travel[a-z]*|time machine|back in time
bucle temporal:time loop:bucle (?:temporal|de tiempo)|mismo dia|dia se repite|time loop|same day
efecto mariposa*:butterfly effect:efecto mariposa|butterfly effect
videojuegos:video games|video game|virtual reality|mmorpg|trapped in a video game|virtual world:videojuegos?|realidad virtual|mundos? virtuales?|video games?|virtual reality|vrmmo[a-z]*|mmorpg
atrapados en un juego:trapped in a video game|death game|survival game:atrapad[oa]s? (?:dentro de|en) (?:el |un )?(?:video)?juego|no (?:pueden?|puede) salir|juego (?:de la muerte|mortal)|trapped in (?:a |the )?(?:video )?game|death game
juegos de cartas:card games|based on a card game:cartas (?:magicas|de monstruos)|juego de cartas|card games?
otro mundo:isekai|other world|summoned into another world|parallel world:isekai|otro mundo|mundo paralelo|another world|parallel world
reencarnación:reincarnation:reencarn[a-z]*|reincarnat[a-z]*
mazmorras:dungeon|dungeons:mazmorras?|calabozos?|dungeons?
criaturas de limo:slimes:slimes?|limo|baba
zombis:zombie|zombies|zombie apocalypse:zombis?|zombies?|muertos vivientes
vampiros:vampire|vampires:vampir[oa]s?|vampires?
hombres lobo:werewolf|werewolves:hombres? lobo|ninos? lobo|werewolf|werewolves|wolf children
parásitos:parasite:parasitos?|parasites?
sirenas:mermaid|mermaids:sirenas?|mermaids?
ángeles:angel|angels:angeles?|angel[s]?
dinosaurios:dinosaurs|dinosaur:dinosaurios?|dinosaurs?
monstruos gigantes:kaiju|kaijuu|daikaijuu:kaijuu?s?|monstruos? gigantes?|giant monsters?
cocina:cooking|food preparation|culinary:cocina[a-z]*|cociner[oa]s?|chefs?|recetas?|cooking
perros:dogs|dog:perros?|perritos?|dogs?
gatos:cats|cat|domestic cat:gatos?|gatitos?|cats?
fantasmas:ghost|ghosts:fantasmas?|ghosts?
motos:motorcycles|motorcycle:motos?|motocicletas?|motorcycles?
carreras:motorsport|car racing:carreras? de (?:coches|autos|carros)|automovilismo|car racing
ciencia:scientist|scientists|science|technology:cientific[oa]s?|ciencia|scientists?|science
entrenamiento:training:entrena[a-z]*|train(?:ing|s)?
maestros:teacher|teachers:profesor(?:a|es)?|maestr[oa]s?|teachers?
venganza:revenge:venganza|vengar[a-z]*|revenge
mundo criminal:yakuza|mafia|gangs:mafias?|yakuza|pandillas?|gangs?
"""


def project(source, target):
    raw = json.loads(source.read_bytes())
    db = sqlite3.connect((pathlib.Path(__file__).resolve().parents[1] / 'Resources/NekoIndex.sqlite').as_uri() + '?mode=ro', uri=True)
    meta = dict(db.execute('SELECT name,value FROM meta'))
    if raw['lastUpdate'] != meta['date'] or raw['license']['url'] != meta['license'] or len(raw['data']) != int(meta['records']):
        raise ValueError('Se necesita la misma edición de anime-offline-database que NekoIndex')
    edition = {rid:(json.loads(card)['title'],yr,kind,quality,bool(link)) for rid,card,yr,kind,quality,link in db.execute(
        'SELECT c.id,c.json,c.yr,c.kind,c.quality,f.id FROM cards c LEFT JOIN facts f ON f.id=c.id')}
    definitions = []
    by_tag = collections.defaultdict(set)
    for line in CLUES.splitlines():
        if not line: continue
        label,tags,pattern = line.split(':',2)
        re.compile(pattern)
        for tag in tags.split('|'): by_tag[tag].add(len(definitions))
        definitions.append([label,pattern,[]])
    docs = []
    rid = 0
    for r in raw['data']:
        title = catalog.clean(r['title'])
        year,kind = r['animeSeason'].get('year') or 0,r['type']
        tags = set(r['tags'])
        if not catalog.safe(title) or 'sex' in tags or any(catalog.EXCLUDE.search(t) for t in tags) or r['status']=='UPCOMING':continue
        if year>int(raw['lastUpdate'][:4]) or kind=='UNKNOWN':continue
        rid += 1
        if edition[rid][:3] != (title,year,kind): raise ValueError('ID de catálogo distinto en la obra '+str(rid))
        _,_,_,quality,canonical = edition[rid]
        if not canonical or not year or len(title)>100: continue
        hits = collections.Counter(i for tag in tags for i in by_tag.get(tag,()))
        if not hits: continue
        for i,n in hits.items():definitions[i][2].append(4*len(docs)+min(3,n-1))
        docs.append([rid,title,year,int(kind=='MOVIE'),round(quality*100)])
    if rid!=len(edition): raise ValueError('Número incompleto de obras')
    payload = [docs, [row for row in definitions if row[2]]]
    # Una función aislada permite que WebKit posponga el análisis y la creación de objetos.
    data = json.dumps(payload,separators=(',',':'),ensure_ascii=False).replace('<','\\u003c').replace('>','\\u003e').replace('\u2028','\\u2028').replace('\u2029','\\u2029')
    target.write_text('// anime-offline-database · '+meta['date']+' · ODbL 1.0 · NekoIndex.LICENSE · Tools/clues.py\n;globalThis.NekoClueData=()=>'+data+'\n',encoding='utf-8')
    print(len(docs),'obras,',len(payload[1]),'conceptos,',sum(len(x[2]) for x in payload[1]),'relaciones,',target.stat().st_size,'bytes')


if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source',type=pathlib.Path)
    parser.add_argument('target',type=pathlib.Path)
    opts=parser.parse_args()
    project(opts.source,opts.target)
