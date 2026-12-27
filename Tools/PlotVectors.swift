import Foundation
import NaturalLanguage

/// Offline compiler for a temporary corpus exported by plot_words.py.
@main struct BuildPlotVectors {
    private struct Corpus:Decodable {
        struct Document:Decodable {let id:Int; let text:String}
        let date:String
        let documents:[Document]
    }

    static func main() throws {
        guard CommandLine.arguments.count == 3,
              let model=NLEmbedding.sentenceEmbedding(for:.spanish) else { throw CocoaError(.featureUnsupported) }
        let input=URL(fileURLWithPath:CommandLine.arguments[1])
        let output=URL(fileURLWithPath:CommandLine.arguments[2])
        let corpus=try JSONDecoder().decode(Corpus.self,from:Data(contentsOf:input))
        let dim=model.dimension, count=corpus.documents.count
        guard (1...1024).contains(dim), (1...50000).contains(count), dim*count<=4000000,
              let date=Int(corpus.date.replacingOccurrences(of:"-",with:"")), (19000101...29991231).contains(date) else {
            throw CocoaError(.coderInvalidValue)
        }
        var data=Data("NEKOPLT1".utf8)
        func append(_ n:Int) {
            withUnsafeBytes(of:UInt32(n).littleEndian) { data.append(contentsOf:$0) }
        }
        append(date)
        append(model.revision)
        append(dim)
        append(count)
        var previous=0
        for row in corpus.documents {
            try autoreleasepool {
                guard row.id>previous,row.id<=150000,!row.text.isEmpty,
                      let vector=model.vector(for:row.text), vector.count==dim,
                      vector.allSatisfy(\.isFinite), let peak=vector.map(abs).max(),peak>0 else {
                    throw CocoaError(.coderInvalidValue)
                }
                previous=row.id
                append(row.id)
                data.append(contentsOf:vector.map { UInt8(bitPattern:Int8(($0/peak*127).rounded())) })
            }
        }
        try data.write(to:output,options:.atomic)
        print(count,"obras",dim,"dimensiones",model.revision,"revisión",data.count,"bytes")
    }
}
