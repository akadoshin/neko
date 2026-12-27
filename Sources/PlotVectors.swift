import Foundation
import NaturalLanguage
import Accelerate

/// Owned by Knowledge. Uses the same Spanish model revision as the offline corpus.
final class PlotVectors {
    // La covarianza de las sinopsis corrige direcciones frecuentes del modelo.
    // Se combina con el coseno original para conservar similitudes comunes.
    private struct Projection {
        let mean,transform,matrix:[Float]
        init?(_ input:[Float], rows:Int,dim:Int) {
            let d=vDSP_Length(dim),n=vDSP_Length(rows)
            var mean=[Float](repeating:0,count:dim)
            vDSP_mmul([Float](repeating:1/Float(rows),count:rows),1,input,1,&mean,1,1,d,n)
            var centered=input,transposed=input
            for row in 0..<rows { for col in 0..<dim { centered[row*dim+col]-=mean[col] } }
            vDSP_mtrans(centered,1,&transposed,1,d,n)
            var gram=[Float](repeating:0,count:dim*dim)
            vDSP_mmul(transposed,1,centered,1,&gram,1,d,d,n)
            // Cholesky de XᵀX + λI. La regularización limita la ganancia en
            // componentes de varianza casi nula. Resolver L·W = I por filas.
            var inverse=[Float](repeating:0,count:dim*dim)
            let ok=gram.withUnsafeMutableBufferPointer { g in
                inverse.withUnsafeMutableBufferPointer { v -> Bool in
                    guard let lower=g.baseAddress,let transform=v.baseAddress else {return false}
                    for i in 0..<dim {
                        let li=lower+i*dim,wi=transform+i*dim
                        wi[i]=1
                        for j in 0...i {
                            var dot:Float=0
                            if j>0 { vDSP_dotpr(li,1,lower+j*dim,1,&dot,vDSP_Length(j)) }
                            if i==j {
                                let variance=li[i]+0.01-dot
                                guard variance>0 else {return false}
                                li[i]=sqrt(variance)
                                var scale=1/li[i]
                                vDSP_vsmul(wi,1,&scale,wi,1,vDSP_Length(i+1))
                            }else{
                                li[j]=(li[j]-dot)/lower[j*dim+j]
                                var a = -li[j]
                                vDSP_vsma(transform+j*dim,1,&a,wi,1,wi,1,vDSP_Length(j+1))
                            }
                        }
                    }
                    return true
                }
            }
            guard ok else {return nil}
            var rotated=[Float](repeating:0,count:input.count)
            vDSP_mmul(inverse,1,transposed,1,&rotated,1,d,n,d)
            vDSP_mtrans(rotated,1,&centered,1,n,d)
            for row in 0..<rows {
                let span=row*dim..<(row+1)*dim
                let norm=sqrt(centered[span].reduce(0){$0+$1*$1})
                guard norm.isFinite,norm>0 else {return nil}
                for j in span {centered[j]/=norm}
            }
            self.mean=mean
            self.transform=inverse
            self.matrix=centered
        }

        func scores(_ query:[Float],rows:Int) -> [Float]? {
            let d=vDSP_Length(mean.count)
            var adjusted=query
            vDSP_mmul(transform,1,zip(query,mean).map(-),1,&adjusted,1,d,1,d)
            let norm=sqrt(adjusted.reduce(0){$0+$1*$1})
            guard norm.isFinite,norm>0 else {return nil}
            var scores=[Float](repeating:0,count:rows)
            vDSP_mmul(matrix,1,adjusted.map{$0/norm},1,&scores,1,vDSP_Length(rows),1,d)
            return scores
        }
    }

    // Quitar el marco de la pregunta sin modificar el texto del chat.
    private static func description(_ text:String) -> String {
        let title=#"(?:serie|anime|pel[ií](?:cula)?|show|t[ií]tulo)"#
        let naming=#"(?:(?:qu[eé]|q|cu[aá]l)(?: \#(title))? (?:es|era|fue|ser[aá])|c[oó]mo (?:se )?(?:llama(?:ba)?|titula(?:ba)?))"#
        let trim=CharacterSet.whitespacesAndNewlines.union(.punctuationCharacters)
        let q=text.split(whereSeparator:{$0.isWhitespace}).joined(separator:" ").trimmingCharacters(in:trim)
        let suffix=#"[¿? .,!]+(?:\#(naming)|nombre(?: del anime)?|\#(title))$"#
        let prefix=#"^(?:\#(naming)|me acuerdo de|(?:no )?recuerdo|busco|vi|era|hay)(?: (?:el|la|un|una|esa?|ese))?(?: \#(title))?(?: (?:donde|en (?:el|la) que|de|sobre))? +"#
        let body=q.replacingOccurrences(of:suffix,with:"",options:[.caseInsensitive,.regularExpression])
            .replacingOccurrences(of:prefix,with:"",options:[.caseInsensitive,.regularExpression])
            .trimmingCharacters(in:trim)
        return body.count>=6 ? body:q
    }

    private struct Index {
        let model:NLEmbedding
        let date:Int
        let projection:Projection?
        let ids:[Int]
        let matrix:[Float]

        init?(_ file:URL) {
            guard let size=try? file.resourceValues(forKeys:[.fileSizeKey]).fileSize,
                  (24...4200024).contains(size),
                  let data=try? Data(contentsOf:file,options:.mappedIfSafe),
                  data.count==size,data.starts(with:"NEKOPLT1".utf8) else {return nil}
            func integer(_ offset:Int) -> Int {
                data.withUnsafeBytes { Int(UInt32(littleEndian:$0.loadUnaligned(fromByteOffset:offset,as:UInt32.self))) }
            }
            let date=integer(8),revision=integer(12),dim=integer(16),count=integer(20)
            guard (19000101...29991231).contains(date), (1...1024).contains(dim),
                  (1...50000).contains(count),dim*count<=4000000,size==24+count*(4+dim),
                  NLEmbedding.supportedSentenceEmbeddingRevisions(for:.spanish).contains(revision),
                  let model=NLEmbedding.sentenceEmbedding(for:.spanish,revision:revision),
                  model.dimension==dim else {return nil}
            var ids=[Int](),matrix=[Float](repeating:0,count:count*dim)
            ids.reserveCapacity(count)
            let valid=matrix.withUnsafeMutableBufferPointer { buffer in
                data.withUnsafeBytes { bytes -> Bool in
                    guard let base=bytes.baseAddress,let output=buffer.baseAddress else {return false}
                    for i in 0..<count {
                        let offset=24+i*(dim+4)
                        let id=Int(UInt32(littleEndian:bytes.loadUnaligned(fromByteOffset:offset,as:UInt32.self)))
                        guard id>(ids.last ?? 0),id<=150000 else {return false}
                        ids.append(id)
                        let row=output+i*dim,n=vDSP_Length(dim)
                        vDSP_vflt8((base+offset+4).assumingMemoryBound(to:Int8.self),1,row,1,n)
                        var norm:Float=0
                        vDSP_svesq(row,1,&norm,n)
                        guard norm>0 else {return false}
                        var scale:Float=1/sqrt(norm)
                        vDSP_vsmul(row,1,&scale,row,1,n)
                    }
                    return true
                }
            }
            guard valid else {return nil}
            self.date=date
            self.model=model
            self.projection=Projection(matrix,rows:count,dim:dim)
            self.ids=ids
            self.matrix=matrix
        }
    }

    private let file:URL?
    private var index:Index?
    private var attempted=false

    init(file:URL?=Bundle.main.url(forResource:"NekoPlots",withExtension:"bin")) {
        self.file=file
    }
    func release() {
        index=nil
        attempted=false
    }
    func similarities(_ text:String,indexDate:String?=nil) -> (ids:[Int],scores:[Float])? {
        guard text.utf8.count<=4096,!text.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty,
              !Task.isCancelled else {return nil}
        if !attempted {
            attempted=true
            index=file.flatMap(Index.init)
        }
        guard let index else {return nil}
        if let indexDate, Int(indexDate.replacingOccurrences(of:"-",with:"")) != index.date {return nil}
        let dim=index.model.dimension,count=index.ids.count
        guard let values=index.model.vector(for:Self.description(text)),values.count==dim,!Task.isCancelled else {return nil}
        let norm=sqrt(values.reduce(0){$0+$1*$1})
        guard norm.isFinite,norm>0 else {return nil}
        let query=values.map { Float($0/norm) }
        var scores=[Float](repeating:0,count:count)
        vDSP_mmul(index.matrix,1,query,1,&scores,1,vDSP_Length(count),1,vDSP_Length(dim))
        if let adjusted=index.projection?.scores(query,rows:count) {
            for i in scores.indices {scores[i]=(scores[i]+adjusted[i])/2}
        }
        return (index.ids,scores)
    }

    func neighbors(_ text:String,limit:Int=24,indexDate:String?=nil) -> [(id:Int,score:Double)] {
        guard limit>0,let (ids,scores)=similarities(text,indexDate:indexDate) else {return []}
        return scores.indices.sorted {
            scores[$0]==scores[$1] ? $0<$1 : scores[$0]>scores[$1]
        }.prefix(limit).map { (ids[$0],Double(scores[$0])) }
    }
}
