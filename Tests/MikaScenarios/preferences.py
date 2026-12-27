"""Comprueba las fichas de descubrimiento con el perfil de prueba de prepare_profile.

Estos controles leen lo que llegó a la vista. No llaman al clasificador ni
al sistema de ordenación. Las preferencias de ánimo afectan la cabecera
de la lista y los filtros obligatorios afectan a todos sus resultados.
"""
import re
import unicodedata


def normalize(text):
    return ''.join(c for c in unicodedata.normalize('NFD',str(text or '').lower())
                   if not unicodedata.combining(c)).strip()


def duration(text):
    raw=normalize(text)
    hours=re.search(r'(\d+)\s*h',raw)
    mins=re.search(r'(\d+)\s*m',raw)
    if not hours and not mins:return int(raw) if raw.isdigit() else None
    return (int(hours[1])*60 if hours else 0)+(int(mins[1]) if mins else 0)


def kind(row):
    form=normalize(row.get('presentation'))
    media=normalize(row.get('type')).replace(' ','')
    if form in ('film','parts') or media in ('movie','pelicula','peliculas','largometraje','film'):return 'movie'
    if form=='series' or media in ('tv','tvanime','tvshort','serie','series','tvseries','ona','anime','animes'):return 'series'
    return ''


def check(spec,answer):
    errors=[]
    route=spec['route']
    selected=spec.get('plan',{})
    cards=answer['details']
    required=set(selected.get('genres',[]))
    banned=set(selected.get('avoid',[]))
    themes=set(selected.get('themes',[]))
    forbidden=set(selected.get('avoidThemes',[]))
    limits=selected.get('minMinutes',0),selected.get('minutes',0)
    personal=route in ('recommend','profile','taste','similar','related','trending')
    if personal and 'Terror' not in required:banned.add('Terror')
    names=[row.get('title') for row in cards]
    if len(names)!=len(set(names)):errors.append('duplicate')
    if names!=answer['titles']:errors.append('cardOrder')
    if not spec['view'] and names:errors.append('empty')
    if route=='continue':
        remaining={'Horimiya':(2,16),'Naruto':(4,18)}
        progress=answer.get('progress',[])
        if len(progress)!=len(names) or answer['links']!=len(names):errors.append('resumeControls')
        for name,caption in zip(names,progress):
            episode,left=remaining.get(name,(None,None))
            if not episode or str(episode) not in caption or f'{left} min' not in caption:errors.append('resumeTime')
    if route=='saved' and not set(names).issubset({'Naruto','Haikyuu!!','Sousou no Frieren'}):errors.append('savedOnly')
    mood={'calm':{'Comedia','Recuentos de la vida','Música'},'joy':{'Comedia'},'moving':{'Drama','Romance'}}
    if selected.get('vibe') in mood and cards and not mood[selected['vibe']].intersection(cards[0].get('genres',[])):
        errors.append('moodFit')
    for i,row in enumerate(cards):
        def expect(ok,label):
            if not ok:errors.append(f'card{i}.{label}')
        tags=set(row.get('genres',[]))
        topics=set(row.get('themes',[]))
        sports=set(row.get('sports',[]))
        if personal:
            expect(not normalize(names[i]).startswith('blue lock'),'disliked')
            expect(names[i] not in {'Ao no Hako','Horimiya','Naruto'},'alreadyKnown')
        if selected.get('profileOnly'):expect(tags.intersection({'Romance','Deportes'}),'profileFit')
        if selected.get('format') in ('series','movie'):expect(kind(row)==selected['format'],'kind')
        if required:expect(required & tags if selected.get('anyGenre') else required<=tags,'genre')
        if banned:expect(tags.isdisjoint(banned),'excludedGenre')
        if themes:
            expect(themes<=topics if selected.get('allThemes') else themes & topics,'theme')
        if forbidden:expect(topics.isdisjoint(forbidden),'excludedTheme')
        if selected.get('sports'):expect(sports.intersection(selected['sports']),'sport')
        if selected.get('avoidSports'):expect(sports.isdisjoint(selected['avoidSports']),'excludedSport')
        lo,hi=limits
        if lo or hi:
            minutes=duration(row.get('runtime'))
            expect(minutes and minutes>=lo and (not hi or minutes<=hi),'duration')
    return errors
