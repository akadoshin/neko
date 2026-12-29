const test=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const path=require('node:path')
const read=name=>fs.readFileSync(path.join(__dirname,'../Resources',name+'.js'),'utf8')
function app(language,choice=language){
  const app=vm.createContext({nekoLanguage:language,nekoLanguageChoice:choice,Intl,URL,TextEncoder,TextDecoder})
  for(const file of ['locale','platforms','catalog','cinema','mika-policy','taste','signals','scenes','explore-index','explore','facts','scoreboard','guide']){
    vm.runInContext(read(file),app,{filename:file+'.js'})
  }
  return app
}
const en=app('en'),es=app('es')
const pair=[en,es]

test('Profile suggestions translate the visible genre while retaining its canonical value',()=>{
  const likes=['solar','lunar'].map(slug=>({slug,title:slug,source:'jk',type:'TV',genres:['Misterio']}))
  for(const page of pair){
    const suggestion=page.NekoSignals.suggest({likes})
    assert.equal(suggestion.value,'Misterio')
    assert.equal(suggestion.action,page===en?'Add Mystery':'Añadir Misterio')
    assert.ok(suggestion.reason.includes(page===en?'Mystery':'Misterio'))
    assert.equal(page.NekoLocale.text('Editar géneros'),page===en?'Edit genres':'Editar géneros')
  }
})

test('English and Spanish use the same stored genres, formats and filters',()=>{
  const profile={genres:['Aventura','Música'],avoidGenres:['Terror']}
  const before=JSON.stringify(profile)
  for(const page of pair){
    const labels=page.NekoExplore.labels({include:profile.genres,exclude:profile.avoidGenres})
    assert.deepEqual(Array.from(labels,l=>l.value),['Aventura','Música','Terror'])
    assert.equal(labels[0].text,page===en?'Adventure':'Aventura')
    assert.equal(page.NekoTaste.genre('Adventure'),'Aventura')
    const summary=page.NekoTaste.analyze(profile).summary
    assert.match(summary,page===en?/adventure and music/:/aventura y música/)
    assert.equal(JSON.stringify(profile),before)
  }
})

test('English and Spanish playback controls use the same episode and movie state',()=>{
  for(const page of pair){
    const cinema=page.NekoCinema
    const episode={presentation:'series',number:'1151'}
    assert.equal(cinema.action(episode),page===en?'Play':'Reproducir')
    assert.equal(cinema.part(episode),page===en?'Episode 1151':'Episodio 1151')
    assert.equal(cinema.part({presentation:'film'}),page===en?'Movie':'Película')
  }
})

test('Unsupported settings fall back safely and unknown words are not rewritten',()=>{
  const {NekoLocale:l}=app('invalid','unsupported')
  assert.equal(l.language,'es')
  assert.equal(l.preference,'system')
  assert.equal(en.NekoLocale.tag('my own tag'),'my own tag')
  assert.equal(en.NekoLocale.tag(undefined),undefined)
  assert.equal(en.NekoLocale.text('  Película  '),'  Movie  ')
  assert.equal(en.NekoLocale.text('Serie X'),'Serie X')
  assert.equal(en.NekoLocale.text('constructor'),'constructor')
})

test('Typed English, Spanish and translated shortcut questions have matching local intents',()=>{
  for(const page of pair){
    for(const [question,intent] of [['What’s in my list?','saved'],['Analyze my taste','taste'],
      ['What can I keep watching?','continue'],['¿Qué tengo en mi lista?','saved'],['¿Qué puedo seguir viendo?','continue']])
      assert.equal(page.NekoTaste.plan(question).intent,intent,question)
    const filter=page.NekoTaste.plan('Recommend fantasy movies without horror')
    assert.equal(filter.format,'movie')
    assert.deepEqual([...filter.genres],['Fantasía'])
    assert.deepEqual([...filter.avoid],['Terror'])
    const explore=page.NekoExplore.interpret('Unseen completed series under 15 episodes')
    assert.equal(explore.maxEpisodes,14)
    assert.equal(explore.unseen,true)
    assert.equal(explore.air,'finished')
    assert.equal(explore.format,'series')
  }
})

test('English catalog questions route to rankings, counts and ratings without treating genre names as titles',()=>{
  const canonical=en.NekoLocale.intent
  const count=en.NekoFacts.parse(canonical('How many episodes does One Piece have?'))
  assert.equal(count.mode,'lookup')
  assert.equal(count.names[0],'one piece')
  const longest=en.NekoFacts.parse(canonical('Which series has the most episodes?'))
  assert.equal(longest.mode,'rank')
  assert.equal(longest.metric,'episodes')
  assert.equal(longest.direction,'desc')
  const rated=en.NekoScoreboard.parse(canonical('What is the highest rated series in my favorite genres?'))
  assert.equal(rated.mode,'top')
  assert.equal(rated.byGenre,true)
  assert.equal(rated.title,'')
})

test('Local title lookup preserves names and does not depend on a network or a profile',()=>{
  for(const page of pair){
    for(const title of ['Love and Lies','No Game No Life','The Boy and the Beast']){
      assert.equal(page.NekoTaste.plan('Search for «'+title+'»').query,title)
    }
    const titles=page.NekoExplore.lookupTitle('STEINS;GATE')
    assert.equal(titles[0].title,'Steins;Gate')
    const plan=page.NekoTaste.plan('Search for «Steins;Gate»')
    assert.equal(page.NekoTaste.rank(titles,{},plan)[0].item.title,'Steins;Gate')
    titles.pop()
    assert.equal(page.NekoExplore.lookupTitle('Steins Gate')[0].title,'Steins;Gate')
  }
})

test('Privacy checks also cover English account and contact details',()=>{
  for(const text of ['My phone is','My address is','My name is','Mi nombre es','my bank account']){
    assert.equal(en.NekoTaste.privateMessage(text),true)
  }
})

test('Onboarding, Mika and Home omit an automatic profile name after switching languages',()=>{
  for(const {NekoLocale:locale} of pair){
    assert.equal(locale.unnamed('Mi perfil'),true)
    assert.equal(locale.unnamed('My profile'),true)
    assert.equal(locale.unnamed('Lina'),false)
    const search=locale.intent('Search for «Love and Lies»')
    assert.equal(locale.intent(search),search)
  }
})
