import Foundation
import NaturalLanguage
import SQLite3

// Se ejecuta al preparar la distribución. Nunca toma una biblioteca de usuario como entrada.
@main struct Vectorize {
    static func main() throws {
        guard CommandLine.arguments.count==2, let model=NLEmbedding.sentenceEmbedding(for:.spanish) else {
            throw CocoaError(.featureUnsupported)
        }
        var db: OpaquePointer?
        guard sqlite3_open_v2(CommandLine.arguments[1],&db,SQLITE_OPEN_READWRITE,nil)==SQLITE_OK else { throw CocoaError(.fileWriteUnknown) }
        defer { sqlite3_close(db) }
        func check(_ rc:Int32, _ value:Int32=SQLITE_OK) {
            if rc != value { fatalError(String(cString:sqlite3_errmsg(db))) }
        }
        let rev=model.revision, dim=model.dimension
        var q:OpaquePointer?, save:OpaquePointer?
        check(sqlite3_prepare_v2(db,"SELECT id,caption FROM concepts WHERE vec IS NULL ORDER BY id",-1,&q,nil))
        check(sqlite3_prepare_v2(db,"UPDATE concepts SET vec=? WHERE id=?",-1,&save,nil))
        defer {sqlite3_finalize(q);sqlite3_finalize(save)}
        check(sqlite3_exec(db,"BEGIN",nil,nil,nil))
        let start=Date()
        var count=0
        while sqlite3_step(q)==SQLITE_ROW {
            try autoreleasepool {
                let text=String(cString:sqlite3_column_text(q,1))
                guard let vector=model.vector(for:text),vector.count==dim,let scale=vector.map(abs).max(),scale>0 else {
                    throw CocoaError(.coderInvalidValue)
                }
                let values=vector.map{Int8(($0/scale*127).rounded())}
                values.withUnsafeBytes {
                    check(sqlite3_bind_blob(save,1,$0.baseAddress,Int32(dim),nil))
                    check(sqlite3_bind_int(save,2,sqlite3_column_int(q,0)))
                    check(sqlite3_step(save),SQLITE_DONE)
                    sqlite3_reset(save);sqlite3_clear_bindings(save)
                }
                count+=1
                if count%1000==0 {print(count,Date().timeIntervalSince(start));fflush(stdout)}
            }
        }
        check(sqlite3_exec(db,"INSERT INTO meta VALUES('revision','\(rev)'),('dimension','\(dim)');COMMIT;VACUUM",nil,nil,nil))
        print("Temas vectorizados",count,"dimensiones",dim,"revisión",rev,"segundos",Date().timeIntervalSince(start))
    }
}
