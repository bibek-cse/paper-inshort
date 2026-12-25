package io.github.bibekcse.paperinshot

import android.content.*
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.os.Environment
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import org.json.JSONObject
import java.io.*
import java.net.URL
import javax.net.ssl.HttpsURLConnection

/** Only app-owned documents are addressable. No raw paths or arbitrary URLs from the web layer. */
internal object PaperFiles {
    const val LIMIT = 60L * 1024 * 1024
    private const val RESERVE = 128L * 1024 * 1024
    private val idPattern = Regex("[a-f0-9]{64}")
    private val hosts = setOf("arxiv.org", "export.arxiv.org", "openaccess.thecvf.com",
        "ieeexplore.ieee.org", "dl.acm.org", "link.springer.com", "openreview.net",
        "aclanthology.org", "proceedings.mlr.press", "www.isca-archive.org",
        "proceedings.neurips.cc", "papers.nips.cc", "www.nature.com", "onlinelibrary.wiley.com",
        "www.sciencedirect.com", "www.mdpi.com", "www.ijcai.org")
    fun valid(id: String) = idPattern.matches(id)
    private fun locations(ctx: Context): List<Pair<String,File>> {
        val dirs = ctx.getExternalFilesDirs(Environment.DIRECTORY_DOCUMENTS).filterNotNull()
        val cards = dirs.filter { Environment.isExternalStorageRemovable(it) &&
            Environment.getExternalStorageState(it) == Environment.MEDIA_MOUNTED }
        return cards.map { "SD card" to File(it, "Papers") } + listOf("Device" to File(ctx.filesDir,"Papers"))
    }
    fun find(ctx: Context, id: String): Pair<String, File>? {
        require(valid(id))
        return locations(ctx).map { (label,dir) -> label to File(dir,"$id.pdf") }
            .firstOrNull { it.second.isFile && it.second.length() in 10..LIMIT }
    }
    fun status(ctx: Context,id: String): JSONObject {
        val entry = find(ctx,id)
        return JSONObject().put("card",entry!=null || locations(ctx).any { it.first=="SD card" }).put("where",entry?.first ?: "").put("bytes",entry?.second?.length() ?: 0L)
    }
    private fun store(ctx:Context,id:String,stream:InputStream,length:Long) {
        require(valid(id) && length<=LIMIT)
        val dir=locations(ctx).firstOrNull { (_,folder) ->
            (folder.isDirectory || folder.mkdirs()) && folder.usableSpace > RESERVE + (if(length>0)length else LIMIT)
        }?.second ?: throw IOException("Storage full")
        val target=File(dir,"$id.pdf")
        val temp=File.createTempFile("paper-", ".part", dir)
        try {
            var size=0L
            val buf=ByteArray(64*1024)
            temp.outputStream().use { out ->
                while(true){
                    val n=stream.read(buf)
                    if(n<0)break
                    size+=n
                    if(size>LIMIT || Thread.currentThread().isInterrupted)throw IOException("Size or interrupt")
                    out.write(buf,0,n)
                }
                out.fd.sync()
            }
            require(size>=10 && (length<=0 || size==length))
            RandomAccessFile(temp,"r").use { file ->
                val header=ByteArray(5)
                file.readFully(header)
                require(String(header,Charsets.US_ASCII)=="%PDF-")
                val end=ByteArray(minOf(size,2048L).toInt())
                file.seek(size-end.size);file.readFully(end)
                require(String(end,Charsets.ISO_8859_1).contains("%%EOF"))
            }
            check(temp.renameTo(target))
        } finally { temp.delete() }
    }
    fun importPdf(ctx:Context,id:String,uri:Uri) {
        require(uri.scheme=="content")
        if(find(ctx,id)!=null)return
        ctx.contentResolver.openInputStream(uri)!!.use { store(ctx,id,it,-1) }
    }
    fun download(ctx:Context,id:String,source:String) {
        if(find(ctx,id)!=null)return
        require(source.length<=2048)
        var url=URL(source)
        for(step in 0..3){
            require(url.protocol=="https" && url.host.lowercase() in hosts && url.userInfo==null &&
                url.port in listOf(-1,443))
            val c=url.openConnection() as HttpsURLConnection
            try{
                c.connectTimeout=8000;c.readTimeout=15000;c.instanceFollowRedirects=false;c.useCaches=false
                c.setRequestProperty("Accept","application/pdf")
                c.setRequestProperty("Accept-Encoding","identity")
                if(c.responseCode in listOf(301,302,303,307,308)){
                    url=URL(url,c.getHeaderField("Location") ?: throw IOException())
                    continue
                }
                require(c.responseCode==200 && c.contentType?.contains("html",true)!=true)
                c.inputStream.use { store(ctx,id,it,c.contentLengthLong) }
                return
            } finally { c.disconnect() }
        }
        throw IOException("Redirect limit")
    }
}

// Grant a PDF reader temporary access to just the requested file, including removable storage.
class PaperProvider : ContentProvider() {
    override fun onCreate()=true
    private fun file(uri: Uri): File {
        if(uri.pathSegments.size!=1)throw FileNotFoundException()
        return PaperFiles.find(requireNotNull(context),uri.lastPathSegment.orEmpty())?.second ?: throw FileNotFoundException()
    }
    override fun getType(uri: Uri)="application/pdf"
    override fun openFile(uri: Uri,mode:String): ParcelFileDescriptor {
        require(mode=="r")
        return ParcelFileDescriptor.open(file(uri),ParcelFileDescriptor.MODE_READ_ONLY)
    }
    override fun query(uri:Uri, projection:Array<out String>?,selection:String?,selectionArgs:Array<out String>?,sortOrder:String?):Cursor {
        val f=file(uri)
        val columns=listOf(OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE).filter { projection==null || it in projection }
        return MatrixCursor(columns.toTypedArray()).apply {
            addRow(columns.map { if(it==OpenableColumns.SIZE) f.length() else f.name })
        }
    }
    override fun insert(uri:Uri,values:ContentValues?):Uri?=null
    override fun update(uri:Uri,values:ContentValues?,selection:String?,selectionArgs:Array<out String>?)=0
    override fun delete(uri:Uri,selection:String?,selectionArgs:Array<out String>?)=0
}
