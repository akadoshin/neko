import Foundation
import SQLite3
import NaturalLanguage
import Accelerate

/// Metadatos de referencia públicos. No recibe objetos de perfil ni direcciones de vídeo.
actor Knowledge {
    static let shared = Knowledge(file:Bundle.main.url(forResource:"NekoIndex",withExtension:"sqlite"))
    private enum Fault: Error { case input, unavailable, corrupt }
    private struct Request: Decodable {
        let op:String
        let text:String?
        let names:[String]?
        let format:String?
        let minutes:Int?
        let semantic:Bool?
        let metric,direction,origin,status,season,studio:String?
        let min,max,year:Int?
        let genres:[String]?
    }
    private final class Store {
        let handle:OpaquePointer
        init(_ file:URL) throws {
            var raw:OpaquePointer?
            guard sqlite3_open_v2(file.path,&raw,SQLITE_OPEN_READONLY|SQLITE_OPEN_NOMUTEX,nil)==SQLITE_OK, let raw else {
                sqlite3_close(raw);throw Fault.unavailable
            }
            handle=raw
            sqlite3_exec(raw,"PRAGMA query_only=1; PRAGMA trusted_schema=OFF; PRAGMA temp_store=MEMORY; PRAGMA cache_size=-4096",nil,nil,nil)
        }
        deinit { sqlite3_close(handle) }
        func rows(_ sql:String, _ args:[String]=[], _ visit:(OpaquePointer)throws->Void) throws {
            var raw:OpaquePointer?
            guard sqlite3_prepare_v2(handle,sql,-1,&raw,nil)==SQLITE_OK,let s=raw else { throw Fault.corrupt }
            defer { sqlite3_finalize(s) }
            for (i,v) in args.enumerated() {
                guard sqlite3_bind_text(s,Int32(i+1),v,-1,unsafeBitCast(-1,to:sqlite3_destructor_type.self))==SQLITE_OK else {throw Fault.input}
            }
            while true {
                let code=sqlite3_step(s)
                if code==SQLITE_DONE {return}
                guard code==SQLITE_ROW else { throw Fault.corrupt }
                try visit(s)
            }
        }
        static func text(_ s:OpaquePointer,_ i:Int32) -> String {
            sqlite3_column_text(s,i).map{String(cString:$0)} ?? ""
        }
    }
    private struct Entry {
        let id,topic,minutes:Int
        let kind:String
        let order:Double
    }
    private let file:URL?
    private var db:Store?
    private var meta=[String:String]()
    private let plots:PlotVectors
    private let multilingual:Multilingual
    private var lexicon:PlotLexicon?
    private var model:NLEmbedding?
    private var dimension=0
    private var embeddings=[Float]()
    private var inventory=[Entry]()
    init(file:URL?) {
        self.file=file
        let folder=file?.deletingLastPathComponent()
        plots=PlotVectors(file:folder?.appendingPathComponent("NekoPlots.bin"))
        multilingual=Multilingual(file:folder?.appendingPathComponent("NekoMulti.bin"))
    }

    private func open() throws -> Store {
        if let db {return db}
        guard let file else {throw Fault.unavailable}
        let conn=try Store(file)
        var info=[String:String]()
        try conn.rows("PRAGMA user_version") {if sqlite3_column_int($0,0) != 1 {throw Fault.corrupt}}
        try conn.rows("SELECT name,value FROM meta") {info[Store.text($0,0)]=Store.text($0,1)}
        guard let n=Int(info["cards"] ?? ""), (1...150000).contains(n) else {throw Fault.corrupt}
        meta=info
        db=conn
        return conn
    }
    private func available() -> Bool {
        guard let revision=Int(meta["revision"] ?? ""),revision>0 else {return false}
        return NLEmbedding.supportedSentenceEmbeddingRevisions(for:.spanish).contains(revision)
    }
    private func setup(_ conn:Store) throws {
        if model != nil {return}
        guard available(),let revision=Int(meta["revision"] ?? ""),
              let dim=Int(meta["dimension"] ?? ""),dim>0,dim<=2048,
              let size=Int(meta["concepts"] ?? ""),size>0,size<=100000,dim*size<=24000000,
              let embed=NLEmbedding.sentenceEmbedding(for:.spanish,revision:revision),embed.dimension==dim else {throw Fault.unavailable}
        var matrix=[Float](repeating:0,count:(size+1)*dim),index=[Entry]()
        var read=0
        try matrix.withUnsafeMutableBufferPointer { ptr in
            try conn.rows("SELECT id,vec FROM concepts") {row in
                let at=Int(sqlite3_column_int(row,0))
                guard (1...size).contains(at),sqlite3_column_bytes(row,1)==dim,
                      let raw=sqlite3_column_blob(row,1) else {throw Fault.corrupt}
                let dst=ptr.baseAddress!+at*dim
                vDSP_vflt8(raw.assumingMemoryBound(to:Int8.self),1,dst,1,vDSP_Length(dim))
                var norm:Float=0
                vDSP_svesq(dst,1,&norm,vDSP_Length(dim))
                guard norm>0 else {throw Fault.corrupt}
                var scale:Float=1/sqrt(norm)
                vDSP_vsmul(dst,1,&scale,dst,1,vDSP_Length(dim))
                read+=1
            }
        }
        guard read==size else {throw Fault.corrupt}
        try conn.rows("SELECT id,flavor,minutes,kind,quality FROM cards WHERE flavor>0 AND yr>0") {row in
            let topic=Int(sqlite3_column_int(row,1))
            guard (1...size).contains(topic), index.count<150000 else {throw Fault.corrupt}
            index.append(Entry(id:Int(sqlite3_column_int(row,0)),topic:topic,minutes:Int(sqlite3_column_int(row,2)),kind:Store.text(row,3),order:sqlite3_column_double(row,4)))
        }
        dimension=dim
        embeddings=matrix
        inventory=index
        model=embed
    }
    func releaseVectors(){
        lexicon=nil
        plots.release()
        multilingual.release()
        embeddings=[];inventory=[];model=nil;dimension=0
    }
    private static func normalize(_ text:String) -> String {
        text.lowercased().decomposedStringWithCompatibilityMapping.unicodeScalars
            .filter{CharacterSet.letters.contains($0) && !CharacterSet.nonBaseCharacters.contains($0) || CharacterSet.decimalDigits.contains($0)}
            .map(String.init).joined()
    }
    private static let stop:Set<String>=Set("a quiero busco ver anime algo una unas un unos el la las los de con al mi para que me en como dame esta hoy serie pelicula peliculas series no sin hay tengo sobre hasta por y o se su cual es donde puedes recomiendame minutos tiempo dure menos".split(separator:" ").map(String.init))
    private static func tokens(_ text:String) -> [String] {
        let words=text.folding(options:[.diacriticInsensitive,.caseInsensitive],locale:Locale(identifier:"es_CO"))
            .split{!$0.isLetter && !$0.isNumber}.map(String.init)
        var seen=Set<String>()
        return Array(words.filter{$0.count>1 && $0.count<=48 && !stop.contains($0) && seen.insert($0).inserted}.prefix(14))
    }
    // Solo se consultan frases del vocabulario del índice. Las palabras de la consulta nunca
    // se interpolan en SQL. Los alias multilingües corroboran que el tema sea central.
    private struct Facet {
        let pattern:String
        let topic:String
        let supporting:[String]
        let titleWords:[String]
        init(_ pattern:String,_ topic:String,_ supporting:[String]=[],_ titleWords:[String]=[]){
            self.pattern=pattern
            self.topic=topic
            self.supporting=supporting
            self.titleWords=titleWords
        }
    }
    private static let facets:[Facet]=[
        Facet(#"(?:viaj\w* (?:en|a traves de|por) el tiempo|viajes? temporales?|viajar al futuro|time travel|retroceder en el tiempo|(?:volver|viajar|regresar|cambiar|revivir|alterar|retroceder|retornar|vuelve|regresa|viaja) (?:al|el|en el) pasado)"#,
              "Viajes en el tiempo",["viajar al pasado y cambiar el futuro","un día que se repite en un bucle temporal","Ciencia ficción","Suspenso","Misterio"],["time","tiempo","toki"]),
        Facet(#"(?:bucle(?:s)? temporal(?:es)?|time loop|dia que se repite|repite el mismo dia)"#,"un día que se repite en un bucle temporal",["Viajes en el tiempo","Suspenso","Misterio"]),
        Facet(#"(?:herman[oa]s|siblings|brothers|sisters)"#,"hermanos y hermanas",["Familia"]),
        Facet(#"(?:tragedia[s]?|tragic[oa]s?)"#,"tragedia",["Drama","Suspenso"]),
        Facet(#"(?:voleibol|voley(?:bol)?|volleyball|volley)"#,"voleibol",["Deportes","Rivalidad","Superación","Drama"],["volley","volleyball","voleibol","pallavolo"]),
        Facet(#"(?:futbol|soccer|football)"#,"fútbol",["Deportes","Rivalidad","Superación"],["football","futbol","soccer","calcio"]),
        Facet(#"(?:baloncesto|basquet(?:bol)?|basket(?:ball)?)"#,"baloncesto",["Deportes","Rivalidad","Superación"],["basket","basketball","baloncesto"]),
        Facet(#"(?:beisbol|baseball)"#,"béisbol",["Deportes","Rivalidad","Superación"],["baseball","beisbol","yakyuu"]),
        Facet(#"(?:cocin\w*|chefs?|recetas?|culinari\w*|gastronom\w*|comida|restaurantes?|reposteria|cooking|gourmet)"#,"Cocina",
              ["cocinar y preparar comida","Mundo laboral","Recuentos de la vida"],["cocina","chef","cook","cooking","kitchen","food","comida","cuisine","gourmet","restaurant","restaurante","meshi","ryouri","shokudou","pastry","patisserie"]),
        Facet(#"(?:espacio(?: exterior)?|espacial(?:es)?|naves?|astronautas?|galaxia[s]?|space)"#,"Espacio",["viajes espaciales en naves","Ciencia ficción","Aventura"],["space","uchuu","espacio","galaxy","star"]),
        Facet(#"(?:comedia romantica|romcom|romance y comedia|romantic comedy)"#,"comedia romántica",["Romance","Comedia","primer amor"]),
        Facet(#"(?:tranquil[oa]s?|tranquilidad|relajar\w*|relajante|iyashikei|desconectar|descansar)"#,"tranquilidad y descanso para relajarse",["Recuentos de la vida","vida cotidiana y costumbres","naturaleza","paisaje rural y campo"]),
        Facet(#"(?:inteligencia artificial|artificial intelligence)"#,"inteligencia artificial",["Ciencia ficción","Robots"]),
        Facet(#"(?:robots?|mechas?)"#,"Robots",["máquinas y robots gigantes","Ciencia ficción"]),
        Facet(#"(?:detectives?|investigacion|resolver crimenes)"#,"Investigación",["crímenes y detectives","Misterio","Suspenso"],["detective","detectives"]),
        Facet(#"(?:escuela de magia|academia de magia)"#,"escuela de magia",["Magia","Vida escolar"]),
        Facet(#"(?:isekai|otro mundo|otros mundos)"#,"Otros mundos",["Fantasía","Aventura","reencarnación en otra vida"]),
        Facet(#"(?:terror psicologico|horror psicologico)"#,"terror psicológico",["Terror","mente y psicología"]),
        Facet(#"(?:artes marciales|martial arts)"#,"Artes marciales",["Acción","Rivalidad","Superación"]),
        Facet(#"(?:samurais?|samuray|espadachines)"#,"samuráis y espadas",["Artes marciales","Aventura histórica","Acción"]),
        Facet(#"(?:oceano[s]?|piratas?|alta mar|navegantes?)"#,"aventura en alta mar",["Aventura"],["pirate","sea","ocean","pirata"]),
        Facet(#"(?:fantasmas?|espectros)"#,"fantasmas",["Sobrenatural"]),
        Facet(#"(?:dragones?|dragon)"#,"dragones",["Fantasía"]),
        Facet(#"(?:zombis?|zombies?|muertos vivientes)"#,"zombis",["Supervivencia","Terror"]),
        Facet(#"(?:vampiros?|vampires?)"#,"vampiros",["Sobrenatural"]),
        Facet(#"(?:brujas?|hechiceras?)"#,"brujas",["Magia"]),
        Facet(#"(?:aventura historica|historico|medieval)"#,"Aventura histórica"),
        Facet(#"(?:mundo laboral|oficina|lugar de trabajo)"#,"Mundo laboral"),
        Facet(#"(?:deportes? de equipo|deportes? en equipo)"#,"Deportes de equipo",["Deportes","Superación"]),
        Facet(#"(?:magia|magos?)"#,"Magia",["Fantasía"]),
        Facet(#"(?:vida cotidiana|slice of life|recuentos de la vida)"#,"Recuentos de la vida"),
        Facet(#"(?:amistad|amigos?)"#,"Amistad"),
        Facet(#"(?:ciencia ficcion|sci fi)"#,"Ciencia ficción"),
        Facet(#"(?:terror|horror|miedo)"#,"Terror"),
        Facet(#"(?:suspenso|thriller)"#,"Suspenso"),
        Facet(#"(?:romance|romantico)"#,"Romance"),
        Facet(#"(?:comedia|humor)"#,"Comedia"),
        Facet(#"(?:fantasia|fantastico)"#,"Fantasía"),
        Facet(#"(?:misterio|misterios)"#,"Misterio"),
        Facet(#"(?:accion|action)"#,"Acción"),
        Facet(#"(?:drama|dramatica)"#,"Drama")
    ]
    private static func topics(_ text:String) -> (include:[Facet],exclude:[Facet]) {
        let folded=text.folding(options:[.diacriticInsensitive,.caseInsensitive],locale:Locale(identifier:"es_CO"))
            .split{!$0.isLetter && !$0.isNumber}.joined(separator:" ")
        var include=[Facet](),exclude=[Facet](),ranges=[Range<String.Index>]()
        for facet in facets {
            guard let hit=folded.range(of:"\\b"+facet.pattern+"\\b",options:.regularExpression),
                  !ranges.contains(where:{$0.overlaps(hit)}) else {continue}
            ranges.append(hit)
            let prefix=folded[..<hit.lowerBound]
            if ["sin ","no quiero ","nada de ","ni ","excepto ","evita "].contains(where:prefix.hasSuffix){
                exclude.append(facet)
            }else if include.count<4 {include.append(facet)}
        }
        return (include,exclude)
    }
    private func focused(_ facets:[Facet],_ exclude:[Facet], _ conn:Store, _ filter:String, _ args:[String], _ matches:[Float]) throws -> [(Int,Bool)] {
        let clauses=facets.map{"\"\($0.topic)\""}.joined(separator:" AND ")
        let omitted=exclude.map{" NOT {topics}:\"\($0.topic)\""}.joined()
        let expr="{topics}:("+clauses+")"+omitted
        let words=Set(facets.flatMap(\.titleWords))
        var corroborated=Set<Int>()
        if !words.isEmpty {
            let titles=words.sorted().map{"\"\($0)\""}.joined(separator:" OR ")
            try conn.rows("SELECT rowid FROM words WHERE words MATCH ? LIMIT 4096",[expr+" AND {title aliases}:("+titles+")"]){
                corroborated.insert(Int(sqlite3_column_int($0,0)))
            }
        }
        let sql="""
        SELECT c.id,c.quality,c.kind,c.minutes,c.flavor,k.caption,json_extract(c.json,'$.title')
        FROM words JOIN cards c ON words.rowid=c.id JOIN concepts k ON c.flavor=k.id
        WHERE words MATCH ? AND c.yr>0 AND c.quality>=4 AND \(filter)
        ORDER BY c.quality DESC,c.id LIMIT 384
        """
        var candidates=[(id:Int,score:Double,family:String,semantic:Bool)]()
        let sports:Set<String>=["voleibol","baloncesto","fútbol","béisbol"]
        let requestedSports=Set(facets.map(\.topic)).intersection(sports)
        let needsSport = !requestedSports.isEmpty
        let travel=facets.contains{$0.topic=="Viajes en el tiempo"}
        try conn.rows(sql,[expr]+args){row in
            let id=Int(sqlite3_column_int(row,0))
            let flavor=Int(sqlite3_column_int(row,4))
            let sim=matches.indices.contains(flavor) ? Double(matches[flavor]) : 0
            let labels=Set(Store.text(row,5).components(separatedBy:", "))
            let title=Store.text(row,6)
            let kind=Store.text(row,2)
            let evidence=corroborated.contains(id)
            if needsSport && !labels.contains("Deportes") && !evidence {return}
            var score=sqlite3_column_double(row,1)
            if evidence {score += travel ? 0.35 : 1.45}
            if needsSport && !evidence {
                if !labels.isDisjoint(with:sports.subtracting(requestedSports)) {score-=1}
                if !labels.isDisjoint(with:["guerras y ejércitos","carreras de autos"]) {score-=0.75}
            }
            if kind=="TV" {score+=0.16}
            if sqlite3_column_int(row,3)<10 {score-=0.5}
            if travel && !labels.contains("viajar al pasado y cambiar el futuro") {score-=1.1}
            if facets.contains(where:{$0.topic=="Robots"}) && !labels.contains("máquinas y robots gigantes")
                && !labels.contains("Ciencia ficción") {score-=1}
            for facet in facets {
                let count=facet.supporting.filter{labels.contains($0)}.count
                score+=Double(count)*(travel ? 0.29 : 0.19)
            }
            score+=max(0,sim)*0.45
            let core=title.lowercased().prefix{!":!?".contains($0)}
            let parts=core.split{!$0.isLetter && !$0.isNumber}
            let family=parts.prefix(2).prefix(while:{$0.first?.isNumber != true}).joined()
            candidates.append((id,score,family.isEmpty ? title:family,sim>0))
        }
        let sorted=candidates.sorted{a,b in a.score==b.score ? a.id<b.id : a.score>b.score}
        var seen=Set<String>(),primary=[(Int,Bool)](),other=[(Int,Bool)]()
        for item in sorted {
            if seen.insert(item.family).inserted {primary.append((item.id,item.semantic))}
            else {other.append((item.id,item.semantic))}
        }
        return Array((primary+other).prefix(32))
    }
    private func similarities(_ query:String,_ conn:Store) throws -> [Float] {
        try setup(conn)
        guard let v=model?.vector(for:query),v.count==dimension else {return []}
        let q=v.map(Float.init)
        let norm=sqrt(q.reduce(Float(0)){$0+$1*$1})
        guard norm>0 else {return []}
        let height=embeddings.count/dimension
        var scores=[Float](repeating:0,count:height)
        vDSP_mmul(embeddings,1,q.map{$0/norm},1,&scores,1,vDSP_Length(height),1,vDSP_Length(dimension))
        return scores
    }
    private func neighbors(_ scores:[Float],_ kind:String,_ minutes:Int) -> [Int] {
        guard !scores.isEmpty else {return []}
        var best=[(id:Int,value:Double)]()
        for row in inventory {
            guard kind=="" || kind==row.kind || kind=="TV" && row.kind=="ONA",
                  minutes==0 || (row.minutes>0 && row.minutes<=minutes), row.order>=5, scores[row.topic]>=0.64 else {continue}
            let value=Double(scores[row.topic])+min(9,max(0,row.order))*0.012
            if best.count==64 && best[63].value>=value {continue}
            let pos=best.firstIndex(where:{$0.value<value}) ?? best.count
            best.insert((row.id,value),at:pos)
            if best.count>64 {best.removeLast()}
        }
        return best.map(\.id)
    }
    private func read(_ id:Int, _ conn:Store, terms:Bool=false) throws -> [String:Any]? {
        var item:[String:Any]?
        let sql=terms ? "SELECT c.json,k.caption FROM cards c LEFT JOIN concepts k ON k.id=c.flavor WHERE c.id=?" : "SELECT json FROM cards WHERE id=?"
        try conn.rows(sql,[String(id)]) {s in
            let data=Data(Store.text(s,0).utf8)
            guard data.count<=24000 else {throw Fault.corrupt}
            item=try JSONSerialization.jsonObject(with:data) as? [String:Any]
            if terms {
                let labels=Store.text(s,1)
                item?["terms"]=labels.isEmpty ? [] : labels.components(separatedBy:", ")
            }
        }
        return item
    }
    private static let namedSports:Set<String>=["voleibol","fútbol","baloncesto","béisbol"]
    private func lookup(_ names:[String],_ conn:Store)throws -> [[String:Any]] {
        guard names.count<=96,names.allSatisfy({$0.utf8.count<=512}) else {throw Fault.input}
        var items=[[String:Any]]()
        for (idx,name) in names.enumerated() {
            let term=Self.normalize(name)
            guard term.count>=2 else {continue}
            var ids=[Int]()
            try conn.rows("SELECT id FROM names WHERE term=? LIMIT 2",[term]) {ids.append(Int(sqlite3_column_int($0,0)))}
            guard ids.count==1,var card=try read(ids[0],conn,terms:true) else {continue}
            if let terms=card.removeValue(forKey:"terms") as? [String] {
                if terms.contains("drama triste y tragedia") {card["tragic"]=true}
                let named=terms.filter(Self.namedSports.contains)
                if !named.isEmpty {card["sports"]=named}
            }
            card["at"]=idx
            card.removeValue(forKey:"aliases")
            items.append(card)
        }
        return items
    }
    // Consultas exactas del catálogo. La ordenación y el recuento comparten el
    // mismo predicado. No se consulta una muestra de los vecinos semánticos.
    private func facts(_ req:Request,_ conn:Store) throws -> [String:Any] {
        guard meta["facts"] != nil else {throw Fault.unavailable}
        let names=req.names ?? []
        let metric=req.metric ?? "episodes",direction=req.direction ?? "desc"
        let format=req.format ?? (metric=="episodes" ? "series":"any")
        let origin=req.origin ?? (names.isEmpty ? "jp":"all")
        let allowedOrigins=["jp","cn","all"]
        let genres=req.genres ?? []
        let lo=req.min ?? 0,hi=req.max ?? 100_000_000
        guard ["asc","desc"].contains(direction),["series","movie","any"].contains(format),
              allowedOrigins.contains(origin), (0...100_000_000).contains(lo), (lo...100_000_000).contains(hi),
              genres.count<=14,genres.allSatisfy({!$0.isEmpty && $0.utf8.count<=96}),
              names.count<=8,names.allSatisfy({!$0.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty &&
                  $0.utf8.count<=512 && !$0.contains("\0")}) else {throw Fault.input}
        let value:String
        switch metric {
        case "episodes":value="f.episodes"
        case "minutes":value="f.minutes"
        case "totalMinutes":value="(CASE WHEN f.kind='MOVIE' THEN f.minutes ELSE f.episodes*f.minutes END)"
        case "year":value="f.yr"
        default:throw Fault.input
        }
        var conditions=["f.links>=2","(f.mal>0 OR f.ani>0)","f.poster<>''","\(value)>0"]
        var args=[String]()
        if format=="series" {conditions.append("(f.kind='TV' OR (f.kind='ONA' AND f.episodes>1))")}
        if format=="movie" {conditions.append("f.kind='MOVIE'")}
        if lo>0 {conditions.append("\(value)>=CAST(? AS INTEGER)");args.append(String(lo))}
        if req.max != nil {conditions.append("\(value)<=CAST(? AS INTEGER)");args.append(String(hi))}
        if let year=req.year,year>0 {
            guard (1800...2200).contains(year) else {throw Fault.input}
            conditions.append("f.yr=?");args.append(String(year))
        } else if (req.year ?? 0)<0 {throw Fault.input}
        if let status=req.status,status != "any",!status.isEmpty {
            guard ["finished","ongoing"].contains(status) else {throw Fault.input}
            conditions.append("f.status=?");args.append(status)
        }
        if let season=req.season,season != "any",!season.isEmpty {
            guard ["spring","summer","fall","winter"].contains(season) else {throw Fault.input}
            conditions.append("f.season=?");args.append(season)
        }
        if let studio=req.studio,!studio.isEmpty {
            let term=Self.normalize(studio)
            guard (2...170).contains(term.count) else {throw Fault.input}
            conditions.append("instr(f.studios,?)>0");args.append(term)
        }
        for g in genres {
            let term=Self.normalize(g)
            guard !term.isEmpty else {throw Fault.input}
            conditions.append("instr(f.genres,?)>0");args.append("|"+term+"|")
        }
        let projection="""
        SELECT f.id,f.episodes,f.status,f.season,f.origin,f.links,f.mal,f.ani,f.multi,f.poster,
               f.minutes,f.conflict,c.json
        """
        let base=" FROM facts f JOIN cards c USING(id)"
        func load(_ sql:String, _ parameters:[String], term:String?=nil) throws -> [[String:Any]] {
            var result=[[String:Any]]()
            try conn.rows(projection+sql,parameters){s in
                let raw=Data(Store.text(s,12).utf8)
                guard raw.count<=24000,var row=try JSONSerialization.jsonObject(with:raw) as? [String:Any] else {throw Fault.corrupt}
                func integer(_ at:Int32)->Int {Int(sqlite3_column_int64(s,at))}
                row["id"]=integer(0)
                row["episodes"]=integer(1)
                row["status"]=Store.text(s,2)
                row["season"]=Store.text(s,3)
                row["origin"]=Store.text(s,4)
                row["sources"]=integer(5)
                if integer(6)>0 {row["idMal"]=integer(6)}
                if integer(7)>0 {row["anilist"]=integer(7)}
                row["multiSegment"]=integer(8)==1
                row["picture"]=Store.text(s,9)
                row["totalMinutes"]=row["type"] as? String=="MOVIE" ? integer(10):integer(1)*integer(10)
                row["conflict"]=integer(11)==1
                if let term {row["exact"]=Self.normalize(row["title"] as? String ?? "")==term}
                row["aliases"]=Array((row["aliases"] as? [String] ?? []).prefix(12))
                result.append(row)
            }
            return result
        }
        func ranked(_ scope:String,_ limit:Int) throws -> (Int,[[String:Any]]) {
            let params=scope=="all" ? args:args+[scope]
            let clauses=scope=="all" ? conditions:conditions+["f.origin=?"]
            let filter=" WHERE "+clauses.joined(separator:" AND ")
            var count=0
            try conn.rows("SELECT count(*) FROM facts f"+filter,params) {count=Int(sqlite3_column_int($0,0))}
            let order=direction=="desc" ? " DESC":" ASC"
            let sql=base+filter+" ORDER BY "+value+order+",f.links DESC,f.id LIMIT "+String(limit)
            return (count,try load(sql,params))
        }
        let (checked,items)=names.isEmpty ? try ranked(origin,12):(0,[[String:Any]]())
        // Un título puede no estar en la clasificación (una sola referencia,
        // duración desconocida o género distinto) y conservar ficha propia.
        var matches=[[[String:Any]]]()
        for name in names {
            let term=Self.normalize(name)
            guard !term.isEmpty else {matches.append([]);continue}
            let kind=format=="movie" ? " AND f.kind='MOVIE'":format=="series" ? " AND (f.kind='TV' OR (f.kind='ONA' AND f.episodes>1))":""
            let sql=base+" JOIN names n USING(id) WHERE n.term=?"+kind +
                " ORDER BY (f.links>=2 AND (f.mal>0 OR f.ani>0)) DESC,(f.primary_name=?) DESC, f.links DESC, c.quality DESC,f.id LIMIT 6"
            var candidates=try load(sql,[term,term],term:term)
            // Una traducción puede ser la única ficha de un proveedor y a la vez
            // un alias de una entrada consolidada del mismo año y formato.
            var omitted=Set<Int>()
            for (i,weak) in candidates.enumerated() {
                guard weak["sources"] as? Int == 1,weak["idMal"]==nil,weak["anilist"]==nil,
                      let year=weak["year"] as? Int,year>0, let kind=weak["type"] as? String,
                      weak["exact"] as? Bool == true else {continue}
                let strong=candidates.indices.filter { k in
                    let other=candidates[k]
                    return other["year"] as? Int == year && other["type"] as? String == kind &&
                        (other["sources"] as? Int ?? 0)>=2 && (other["idMal"] != nil || other["anilist"] != nil)
                }
                guard strong.count==1,let k=strong.first else {continue}
                if candidates[k]["episodes"] as? Int != weak["episodes"] as? Int ||
                   candidates[k]["status"] as? String != weak["status"] as? String {
                    candidates[k]["conflict"]=true
                }
                omitted.insert(i)
            }
            matches.append(candidates.indices.filter{!omitted.contains($0)}.map{candidates[$0]})
        }
        var answer:[String:Any]=["date":meta["date"] ?? "","origin":origin,"metric":metric,
                                 "direction":direction,"checked":checked,"items":items,"matches":matches]
        if origin=="jp" && format=="series" && direction=="desc" && names.isEmpty &&
            metric=="episodes" && args.isEmpty && checked>0 {
            let (total,all)=try ranked("all",1)
            if let first=all.first,first["id"] as? Int != items.first?["id"] as? Int {
                answer["alternateLeader"]=first
                answer["alternateChecked"]=total
            }
        }
        return answer
    }

    // Lee solo los arrays JSON generados por plot_words.py y StoryTerms.py.
    // Comparte los identificadores y el vocabulario de Mika sin ejecutar JS.
    private struct PlotLexicon {
        var postings=[String:[Int]]()
        var count=0
        static let ignored=Set("""
        that where from with some which about want know shows show they into what then anime movie name called
        also been have once there gets girl girls young turns story serie animes pelicula peliculas trata mundo
        chica chico chicas chicos nina nino joven nombre cual mujer hombre vida tiene titulo llama llamada
        recuerdo quiero buscando tres otro otra despues algo antes entre sobre busco donde viven vive solo
        siempre tras este esta tanto puede como para alguna series tienen saben
        """.split(whereSeparator: \.isWhitespace).map(String.init))
        init(_ folder:URL?) {
            guard let folder else {return}
            var ids=Set<Int>()
            for (name,prefix,columns) in [("plot-words","NekoPlotWords",6),("story-terms","NekoStoryTerms",2)] {
                let url=folder.appendingPathComponent(name+".js")
                guard let bytes=try? Data(contentsOf:url,options:.mappedIfSafe),bytes.count<=5000000,
                      let start=bytes.range(of:Data(";globalThis.\(prefix)=()=>".utf8))?.upperBound,
                      let rows=try? JSONSerialization.jsonObject(with:bytes[start...]) as? [[Any]],
                      rows.count<=20000 else {continue}
                for row in rows where row.count==columns {
                    guard let id=row.first as? Int,(1...150000).contains(id),let text=row.last as? String else {continue}
                    ids.insert(id)
                    for word in text.split(separator:" ") where word.utf8.count>=4 {
                        postings[String(word),default:[]].append(id)
                    }
                }
            }
            count=ids.count
        }
        func matches(_ terms:[String]) -> [Int:(hits:Int,weight:Double)] {
            var result=[Int:(hits:Int,weight:Double)]()
            for term in terms {
                var forms=[term]
                if term.hasSuffix("s") && term.count>=5 {forms.append(String(term.dropLast()))}
                else {forms.append(term+"s")}
                if term.hasSuffix("es") && term.count>=6 {forms.append(String(term.dropLast(2)))}
                let found=Set(forms.flatMap{postings[$0] ?? []})
                guard !found.isEmpty,found.count*7<count else {continue}
                let idf=min(7,log(Double(count+1)/Double(found.count)))
                for id in found {
                    result[id,default:(0,0)].hits+=1
                    result[id]!.weight+=idf
                }
            }
            return result
        }
    }
    // Normalización por consulta y por índice. Las similitudes proyectadas
    // en español y los cosenos multilingües usan escalas diferentes.
    private struct Scores {
        var byID=[Int:Double]()
        var strong=Set<Int>()
        init(_ values:(ids:[Int],scores:[Float])?,floor:Double) {
            guard let (ids,scores)=values,!ids.isEmpty else {return}
            let average=Double(scores.reduce(0,+))/Double(scores.count)
            let variance=Double(scores.reduce(Float(0)){$0+$1*$1})/Double(scores.count)-average*average
            guard variance>0 else {return}
            let sd=sqrt(variance)
            byID.reserveCapacity(ids.count)
            for (id,raw) in zip(ids,scores) {
                let z=(Double(raw)-average)/sd
                if z>0 {byID[id]=min(7,z)}
                if z>=3 && Double(raw)>=floor {strong.insert(id)}
            }
        }
    }
    private func suggest(_ req:Request,_ conn:Store)throws -> [String:Any] {
        let empty:[String:Any]=["items":[],"semantic":false]
        guard req.semantic==true,!Task.isCancelled,let raw=req.text,raw.utf8.count<=640,
              !raw.contains("\0"),let kind=["any":"","series":"TV","movie":"MOVIE","ova":"OVA","ona":"ONA","special":"SPECIAL"][req.format ?? "any"] else {return empty}
        let text=raw.trimmingCharacters(in:.whitespacesAndNewlines)
        guard text.count>=4,text.contains(where:{$0.isLetter}),
              text.range(of:#"@|https?:|www\.|(?:\d[\s.-]*){7}|(?:sk-|sess-)[\w-]{10,}|\bbearer\s+|\b(?:api|private|secret)[_ -]?key\s*[:=]|\b(?:contrase[ñn]a|password|tel[eé]fono|correo|documento|domicilio|tarjeta|celular|mi nombre es)\b"#,options:[.regularExpression,.caseInsensitive])==nil else {return empty}
        let facets=Self.topics(text)
        let ignored=facets.exclude.reduce(PlotLexicon.ignored){$0.union(Self.tokens($1.topic))}
        let words=Self.tokens(text).filter{$0.count>=4 && !ignored.contains($0)}
        guard !words.isEmpty || !facets.include.isEmpty else {return empty}
        if lexicon==nil {lexicon=PlotLexicon(file?.deletingLastPathComponent())}
        let lexical=lexicon?.matches(words) ?? [:]
        let es=Scores(plots.similarities(text,indexDate:meta["date"]),floor:0.36)
        let multi=Scores(multilingual.similarities(text,indexDate:meta["date"]),floor:0.38)
        guard !Task.isCancelled else {return empty}
        let filter="(?='' OR c.kind=? OR (?='TV' AND c.kind='ONA'))"
        let scope=[kind,kind,kind]
        let focus=facets.include.isEmpty ? [] : try focused(facets.include,facets.exclude,conn,filter,scope,[])
        let rank=Dictionary(uniqueKeysWithValues:focus.enumerated().map{($1.0,$0)})
        var candidates=Set(rank.keys)
        let best=lexical.keys.sorted{a,b in
            let x=lexical[a]!,y=lexical[b]!
            return x.weight==y.weight ? a<b:x.weight>y.weight
        }
        candidates.formUnion(best.prefix(96))
        candidates.formUnion(es.strong.intersection(multi.strong))
        guard !candidates.isEmpty else {return empty}
        let slots=Array(repeating:"?",count:candidates.count).joined(separator:",")
        let sql="""
        SELECT c.id,c.quality,c.kind,k.caption FROM cards c LEFT JOIN concepts k ON c.flavor=k.id
        WHERE c.id IN (\(slots)) AND c.yr>0 AND \(filter)
        """
        let include=Set(facets.include.map(\.topic)),exclude=Set(facets.exclude.map(\.topic))
        var ranked=[(id:Int,score:Double,signals:[String],matched:Int)]()
        try conn.rows(sql,candidates.map(String.init)+scope){s in
            let id=Int(sqlite3_column_int(s,0))
            let quality=sqlite3_column_double(s,1)
            let topics=Set(Store.text(s,3).components(separatedBy:", ").filter{!$0.isEmpty})
            guard exclude.isEmpty || !topics.isEmpty && exclude.isDisjoint(with:topics) else {return}
            let a=es.byID[id] ?? 0,b=multi.byID[id] ?? 0
            let (hits,weight)=lexical[id] ?? (0,0)
            let themed=rank[id]
            let matched=hits+include.intersection(topics).count
            let supported=hits>=2 || hits>0 && (weight>=4.8 || max(a,b)>=2.7)
            let strong=es.strong.contains(id) && multi.strong.contains(id)
            guard themed != nil || supported || strong else {return}
            // La búsqueda FTS puede haber encontrado una frase dentro de una etiqueta más larga.
            if themed==nil && !include.isSubset(of:topics) {return}
            let relevance=include.isEmpty ? weight:min(6,weight)
            var score=relevance+0.85*a+0.70*b+max(-2,quality-6)*0.68
            var signals=[String]()
            if hits>0 {signals.append("words")}
            if let themed {score+=8.0/(1+Double(themed)/6);signals.append("topics")}
            if a>0 {signals.append("spanish")}
            if b>0 {signals.append("multilingual")}
            if Store.text(s,2)=="TV" {score+=0.9}
            if include.isEmpty && hits<2 && !strong && max(a,b)<1 && words.count>=3 {return}
            ranked.append((id,score,signals,matched))
        }
        ranked.sort{ $0.score==$1.score ? $0.id<$1.id:$0.score>$1.score }
        guard let lead=ranked.first,lead.score>=7.4 else {return empty}
        var rows=[[String:Any]](),semantic=false
        // Las consultas largas con pocos términos en común no rellenan el
        // desplegable con coincidencias débiles de una sola palabra.
        let floor=lead.score*(lead.matched>=2 ? 0.73:include.isEmpty && words.count>=3 ? 0.84:0.68)
        for candidate in ranked.prefix(35) {
            guard candidate.score>=floor,
                  var card=try read(candidate.id,conn) else {continue}
            let contributed=candidate.signals.contains("spanish") || candidate.signals.contains("multilingual")
            card["id"]=candidate.id
            card["score"]=candidate.score
            card["signals"]=candidate.signals
            card["semantic"]=contributed
            card["aliases"]=Array((card["aliases"] as? [String] ?? []).prefix(15))
            rows.append(card)
            semantic = semantic || contributed
        }
        return ["items":rows,"semantic":semantic]
    }

    func handle(_ json:String) throws -> String {
        guard json.utf8.count<=60000,let req=try? JSONDecoder().decode(Request.self,from:Data(json.utf8)) else {throw Fault.input}
        let conn=try open()
        func encode(_ result:[String:Any]) throws -> String {
            let bytes=try JSONSerialization.data(withJSONObject:result)
            guard bytes.count<=512000 else {throw Fault.corrupt}
            return String(decoding:bytes,as:UTF8.self)
        }
        switch req.op {
        case "status":
            return try encode(["info":meta,"semantic":available(),"ready":model != nil])
        case "suggest":
            return try encode(suggest(req,conn))
        case "plots":
            guard let text=req.text,!text.isEmpty,text.utf8.count<=1600,!text.contains("\0") else {throw Fault.input}
            let found=plots.neighbors(text,limit:48,indexDate:meta["date"])
            let multilingualRows=multilingual.neighbors(text,limit:48,indexDate:meta["date"])
            return try encode(["neighbors":found.map{["id":$0.id,"score":$0.score] as [String:Any]},
                               "multilingual":multilingualRows.map{["id":$0.id,"score":$0.score] as [String:Any]}])
        case "facts":
            return try encode(facts(req,conn))
        case "lookup":
            return try encode(["items":try lookup(req.names ?? [],conn)])
        case "search","titles":break
        default:throw Fault.input
        }
        guard let text=req.text?.trimmingCharacters(in:.whitespacesAndNewlines),!text.isEmpty,text.utf8.count<=1400,
              !text.contains("\0"),(0...720).contains(req.minutes ?? 0) else {throw Fault.input}
        let literal=req.op=="titles"
        let kind=req.format=="movie" ? "MOVIE" : req.format=="series" ? "TV" : ""
        let minutes=req.minutes ?? 0
        let tokens=Self.tokens(text)
        var exact=[Int](),lexical=[Int](),semantic=[Int]()
        let filter="(?='' OR c.kind=? OR (?='TV' AND c.kind='ONA')) AND (CAST(? AS INTEGER)=0 OR c.minutes BETWEEN 1 AND CAST(? AS INTEGER))"
        let params=[kind,kind,kind,String(minutes),String(minutes)]
        let vectors=(!literal && req.semantic==true && !tokens.isEmpty) ? ((try? similarities(text,conn)) ?? []) : []
        let facets=literal ? (include:[Facet](),exclude:[Facet]()) : Self.topics(text)
        if !facets.include.isEmpty {
            let found=try focused(facets.include,facets.exclude,conn,filter,params,vectors)
            var results=[[String:Any]]()
            for (id,semantic) in found {
                guard var card=try read(id,conn,terms:true) else {continue}
                card["exact"]=false
                card["focus"]=facets.include.map(\.topic)
                card["semantic"]=semantic
                results.append(card)
            }
            return try encode(["items":results,"lexical":found.count,"semantic":found.contains{$0.1}])
        }
        if literal {
            try conn.rows("SELECT id FROM names JOIN cards c USING(id) WHERE term=? AND \(filter) ORDER BY quality DESC, id LIMIT 4",[Self.normalize(text)]+params) {exact.append(Int(sqlite3_column_int($0,0)))}
        }
        if !tokens.isEmpty {
            let phrase=tokens.map{"\""+$0+"\""}.joined(separator:literal ? " AND " : " OR ")
            let expr=literal ? "{title aliases}:("+phrase+")" : "{topics}:("+phrase+")"
            let order=literal ? "bm25(words,4,2,1)" : "bm25(words,4,2,1)*max(0.1,c.quality*c.quality*c.quality)"
            let sql="""
            SELECT words.rowid FROM words JOIN cards c ON c.id=words.rowid
            WHERE words MATCH ? AND \(filter)
            ORDER BY \(order), c.quality DESC,c.id LIMIT 64
            """
            try conn.rows(sql,[expr]+params) {lexical.append(Int(sqlite3_column_int($0,0)))}
        }
        semantic=neighbors(vectors,kind,minutes)
        if !lexical.isEmpty {
            let supported=Set(lexical)
            semantic.removeAll{!supported.contains($0)}
        }else if !facets.exclude.isEmpty {semantic=[]}
        // Reciprocal Rank Fusion. Las escalas de similitud y BM25 no son intercambiables.
        var scores=[Int:Double]()
        for (list,weight) in [(exact,20.0),(lexical,1.0),(semantic,1.0)] {
            for (i,id) in list.enumerated(){scores[id,default:0]+=weight/(24+Double(i+1))}
        }
        let ranked=scores.keys.sorted{scores[$0]! == scores[$1]! ? $0<$1 : scores[$0]! > scores[$1]!}
        var result=[[String:Any]]()
        for id in ranked.prefix(literal ? 10 : 32) {
            guard var item=try read(id,conn,terms:!literal) else {continue}
            item["exact"]=exact.contains(id)
            item["semantic"]=semantic.contains(id)
            result.append(item)
        }
        return try encode(["items":result,"semantic":!semantic.isEmpty,"lexical":lexical.count])
    }
}
