import Foundation

// Las filas son una proyección numérica del catálogo de esta consulta.
// No se reciben nombres, textos, credenciales o identificadores del perfil.
enum Consensus {
    typealias Object = [String:Any]
    private static let channels = ["ani","mal","imdb","jk","tio"]
    private static let invalid = SecondOpinion.Failure.invalid
    private struct Row {
        let index, mask, affinity, support:Int
        let marks:[Int]
        init(_ input:[Int],index:Int,wholeSeries:Bool) throws {
            guard input.count==7,(-500...500).contains(input[5]),(0...2_000_000_000).contains(input[6]) else {throw invalid}
            self.index=index
            affinity=input[5]
            support=input[6]
            var active=0,values=[Int]()
            for (i,m) in input.prefix(5).enumerated() {
                guard (-1000...1000).contains(m) else {throw invalid}
                // Una nota negativa es información adicional, p. ej. IMDb de toda la serie.
                if m>0 || (m<0 && i==2 && wholeSeries) {active |= 1<<i}
                values.append(abs(m))
            }
            marks=values
            mask=active
        }
        func mean(_ use:Int) -> Int {
            var total=0
            for i in marks.indices where (use & (1<<i)) != 0 {total += marks[i]}
            let n=use.nonzeroBitCount
            return (total+n/2)/n
        }
    }
    private static func mask(_ keys:[String]) throws -> Int {
        var result=0
        for name in keys {
            guard let k=channels.firstIndex(of:name),result & (1<<k)==0 else {throw invalid}
            result |= 1<<k
        }
        return result
    }
    static func rank(_ r:Object) throws -> Object {
        guard let action=r["action"] as? String,["score","reviews","compare","affinity","higher","tied","top"].contains(action),
              let n=r["anchors"] as? Int,(0...4).contains(n),
              let table=r["rows"] as? [[Int]],table.count>=n,table.count<=240,
              let forced=r["basis"] as? [String],forced.count<=channels.count,
              (action=="top" ? n==0 : (["affinity","compare"].contains(action) ? n>=2 : n==1)) else {throw invalid}
        var use=try mask(forced)
        let solo=action=="score" || action=="reviews"
        let canIncludeSeries=solo && forced==["imdb"] && r["wholeSeries"] as? Bool == true
        let records=try table.enumerated().map{try Row($0.element,index:$0.offset,wholeSeries:canIncludeSeries)}
        let anchors=records.prefix(n)
        let universe=(1<<channels.count)-1
        let common=anchors.reduce(universe){$0 & $1.mask}
        let ranking=action=="top" || action=="higher" || action=="tied"
        let pool=ranking ? Array(records.dropFirst(n)):Array(anchors)
        // Índice por conjunto de fuentes. Solo se comparan notas medidas con la misma base.
        var buckets=[[Row]](repeating:[],count:universe+1)
        for row in pool {
            let shared=common & row.mask
            var subset=shared
            while subset>0 {
                buckets[subset].append(row)
                subset=(subset-1) & shared
            }
        }
        if use==0 && ranking {
            // Priorizar diversidad con cobertura. Una fuente de una única ficha no
            // puede desplazar a dos fuentes compartidas por muchas series.
            let maxCoverage=buckets.map(\.count).max() ?? 0
            let minimum=min(8,max(1,(maxCoverage+5)/6))
            let choices=(1...universe).filter{buckets[$0].count>=minimum}
            use=choices.max{ a,b in
                if a.nonzeroBitCount != b.nonzeroBitCount {return a.nonzeroBitCount < b.nonzeroBitCount}
                if buckets[a].count != buckets[b].count {return buckets[a].count < buckets[b].count}
                return a>b
            } ?? 0
        } else if use==0 {use=common}
        guard use>0, common & use == use else {
            return ["basis":[String](),"rows":[[Int]](),"checked":0,"reason":"noCommonSource"]
        }
        let names=channels.enumerated().compactMap{(i,key) in use & (1<<i) != 0 ? key:nil}
        let values=buckets[use]
        let pivot=anchors.first?.mean(use) ?? 0
        let personalized=action=="affinity" || (r["personal"] as? Bool == true && ranking && action != "tied")
        var ordered=values.filter{row in
            action=="higher" ? row.mean(use)>pivot : action=="tied" ? row.mean(use)==pivot : true
        }
        ordered.sort { a,b in
            let x=a.mean(use),y=b.mean(use)
            if personalized {
                let left=x+a.affinity,right=y+b.affinity
                if left != right {return left>right}
            }
            if x != y {return x>y}
            if a.support != b.support {return a.support>b.support}
            return a.index<b.index
        }
        let rows=ordered.map{[$0.index,$0.mean(use)]}
        return ["basis":names,"rows":rows,"pivot":pivot,"personal":personalized,
                "checked":values.count,"considered":pool.count,
                "tied":ranking && n==1 ? values.filter{$0.mean(use)==pivot}.count:0]
    }
}
