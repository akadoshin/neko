import Foundation
import Accelerate

/// Knowledge es el único propietario. Señal auxiliar para recuperar candidatos.
/// La puntuación combina similitudes con sinopsis y etiquetas, no es una probabilidad.
final class Multilingual {
    private struct Piece {
        let logp,scale:Float
        let offset:Int
    }

    private struct Index {
        let data:Data
        let date,dim,maxLength:Int
        let lexicon:[String:Piece]
        let ids:[Int]
        let matrix:[Float]

        init?(_ url:URL) {
            var file=url
            file.removeAllCachedResourceValues()
            guard let size=try? file.resourceValues(forKeys:[.fileSizeKey]).fileSize,
                  (24...14000000).contains(size),
                  let data=try? Data(contentsOf:file,options:.mappedIfSafe),
                  data.count==size,data.starts(with:"NEKOMUL1".utf8) else {return nil}
            func integer(_ offset:Int) -> Int {
                data.withUnsafeBytes {Int(UInt32(littleEndian:$0.loadUnaligned(fromByteOffset:offset,as:UInt32.self)))}
            }
            func number(_ offset:Int) -> Float {Float(bitPattern:UInt32(integer(offset)))}
            let date=integer(8),dim=integer(12),tokens=integer(16),count=integer(20)
            guard (19000101...29991231).contains(date),dim==256,
                  (1...40000).contains(tokens),(1...20000).contains(count) else {return nil}
            let end=size-count*(8+dim)
            guard end>=24+tokens*(10+dim) else {return nil}
            var lookup=[String:Piece](),offset=24,longest=0
            lookup.reserveCapacity(tokens)
            for _ in 0..<tokens {
                guard offset+9<=end else {return nil}
                let length=Int(data[offset]),logp=number(offset+1),scale=number(offset+5)
                offset+=9
                guard (1...64).contains(length),offset+length+dim<=end,
                      (-100...0).contains(logp),scale>0,scale<=1,
                      let key=String(bytes:data[offset..<(offset+length)],encoding:.utf8),
                      lookup[key]==nil else {return nil}
                offset+=length
                lookup[key]=Piece(logp:logp,scale:scale,offset:offset)
                longest=max(longest,key.count)
                offset+=dim
            }
            guard offset==end else {return nil}
            var ids=[Int](),matrix=[Float](repeating:0,count:count*dim)
            ids.reserveCapacity(count)
            let valid=matrix.withUnsafeMutableBufferPointer { buffer in
                data.withUnsafeBytes { bytes -> Bool in
                    guard let base=bytes.baseAddress,let output=buffer.baseAddress else {return false}
                    for i in 0..<count {
                        let position=end+i*(dim+8)
                        let id=integer(position),scale=number(position+4)
                        guard id>(ids.last ?? 0),id<=150000,scale>0,scale<=1 else {return false}
                        ids.append(id)
                        let row=output+i*dim,n=vDSP_Length(dim)
                        vDSP_vflt8((base+position+8).assumingMemoryBound(to:Int8.self),1,row,1,n)
                        var weight=scale/1.35
                        vDSP_vsmul(row,1,&weight,row,1,n)
                        var norm:Float=0
                        vDSP_svesq(row,1,&norm,n)
                        guard norm>0,norm<1.1 else {return false}
                    }
                    return true
                }
            }
            guard valid else {return nil}
            self.data=data
            self.date=date
            self.dim=dim
            self.maxLength=longest
            self.lexicon=lookup
            self.ids=ids
            self.matrix=matrix
        }

        // Segmentación Unigram por programación dinámica sobre el vocabulario reducido.
        func query(_ text:String) -> [Float]? {
            var cleaned=""
            for ch in text.precomposedStringWithCompatibilityMapping.lowercased() {
                if let ascii=ch.asciiValue, (33...47).contains(ascii) || (58...64).contains(ascii)
                    || (91...96).contains(ascii) || (123...126).contains(ascii) {
                    cleaned.append(" ")
                    cleaned.append(ch)
                    cleaned.append(" ")
                }else{cleaned.append(ch)}
            }
            let chars=Array("▁"+cleaned.split(whereSeparator:{$0.isWhitespace}).joined(separator:"▁"))
            let count=chars.count
            guard count<=4096 else {return nil}
            var scores=[Float](repeating:-.infinity,count:count+1)
            var previous=[Int](repeating:0,count:count+1)
            var selected=[Piece?](repeating:nil,count:count+1)
            scores[0]=0
            for i in 0..<count {
                if Task.isCancelled {return nil}
                if scores[i]-100>scores[i+1] {
                    scores[i+1]=scores[i]-100
                    previous[i+1]=i
                    selected[i+1]=nil
                }
                var key=""
                for j in i..<min(i+maxLength,count) {
                    key.append(chars[j])
                    guard let piece=lexicon[key] else {continue}
                    let score=scores[i]+piece.logp
                    if score>scores[j+1] {
                        scores[j+1]=score
                        previous[j+1]=i
                        selected[j+1]=piece
                    }
                }
            }
            var query=[Float](repeating:0,count:dim),hasLetters=false,i=count
            data.withUnsafeBytes { raw in
                let bytes=raw.bindMemory(to:Int8.self)
                while i>0 {
                    if let piece=selected[i] {
                        if chars[previous[i]..<i].contains(where:{$0.isLetter}) {hasLetters=true}
                        for j in 0..<dim {query[j]+=Float(bytes[piece.offset+j])*piece.scale}
                    }
                    i=previous[i]
                }
            }
            let norm=sqrt(query.reduce(0){$0+$1*$1})
            guard hasLetters,norm.isFinite,norm>0 else {return nil}
            return query.map{$0/norm}
        }
    }

    private let file:URL?
    private var index:Index?
    private var attempted=false

    init(file:URL?=Bundle.main.url(forResource:"NekoMulti",withExtension:"bin")) {
        self.file=file
    }
    func release() {
        index=nil
        attempted=false
    }
    func similarities(_ text:String,indexDate:String?=nil) -> (ids:[Int],scores:[Float])? {
        guard text.utf8.count<=4096,text.contains(where:{$0.isLetter}),!Task.isCancelled else {return nil}
        if !attempted {
            attempted=true
            index=file.flatMap(Index.init)
        }
        guard let index else {return nil}
        if let indexDate, Int(indexDate.replacingOccurrences(of:"-",with:"")) != index.date {return nil}
        guard let query=index.query(text),!Task.isCancelled else {return nil}
        let count=index.ids.count
        var scores=[Float](repeating:0,count:count)
        vDSP_mmul(index.matrix,1,query,1,&scores,1,vDSP_Length(count),1,vDSP_Length(index.dim))
        return (index.ids,scores)
    }

    func neighbors(_ text:String,limit:Int=32,indexDate:String?=nil) -> [(id:Int,score:Double)] {
        guard limit>0,let (ids,scores)=similarities(text,indexDate:indexDate) else {return []}
        return scores.indices.sorted {
            scores[$0]==scores[$1] ? $0<$1 : scores[$0]>scores[$1]
        }.prefix(limit).map { (ids[$0],Double(max(-1,min(1,scores[$0])))) }
    }
}
