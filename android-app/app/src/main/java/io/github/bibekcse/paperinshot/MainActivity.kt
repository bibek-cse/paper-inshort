package io.github.bibekcse.paperinshot

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.net.ConnectivityManager
import android.net.Network
import android.content.Context
import android.webkit.ValueCallback
import android.webkit.WebSettings
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.WebResourceRequest
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.documentfile.provider.DocumentFile
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors

class MainActivity : ComponentActivity() {
    private val site = "https://bibek-cse.github.io/paper-inshort/"
    private val prefs by lazy { getSharedPreferences("backup", MODE_PRIVATE) }
    private val executor = Executors.newSingleThreadExecutor()
    private val handler = Handler(Looper.getMainLooper())
    private lateinit var web: WebView
    private var restored = false
    private var foreground = false
    private val connectivity by lazy { getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager }
    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            runOnUiThread {
                if (foreground && ::web.isInitialized) {
                    web.evaluateJavascript("window.dispatchEvent(new Event('online')); if(window.PaperInShotRefresh)window.PaperInShotRefresh()", null)
                }
            }
        }
    }
    private var lastWritten: String? = null
    private fun automaticBackupFile(): File? {
        val dirs = getExternalFilesDirs(null).filterNotNull()
        val base = dirs.firstOrNull { Environment.isExternalStorageRemovable(it) }
            ?: dirs.firstOrNull() ?: return null
        val folder = File(base, "PaperInShot")
        if (!folder.exists() && !folder.mkdirs()) return null
        return File(folder, "paperinshot-backup.json")
    }
    private fun backupFolder(): DocumentFile? {
        val uri = prefs.getString("folder", null)?.let(Uri::parse) ?: return null
        val root = DocumentFile.fromTreeUri(this, uri) ?: return null
        return root.findFile("PaperInShot") ?: root.createDirectory("PaperInShot")
    }
    private val selectFolder = registerForActivityResult(ActivityResultContracts.OpenDocumentTree()) { uri ->
        if (uri != null) {
            contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
            prefs.edit().putString("folder", uri.toString()).apply()
            lastWritten = null
            web.evaluateJavascript("window.PaperInShotBackup && window.PaperInShotBackup.sync(true)", null)
        }
    }
    private val alerts by lazy { getSharedPreferences(JobAlerts.STORE, MODE_PRIVATE) }
    private val allowAlerts = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        JobAlerts.set(this, granted)
        web.evaluateJavascript("window.dispatchEvent(new Event('job-permission'))",null)
    }
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if(intent.getBooleanExtra("jobs",false)) web.evaluateJavascript("document.querySelector('[data-tab=jobs]')?.click()",null)
    }
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private val pdfPicker = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        val verified = uri?.takeIf { it.scheme == "content" && web.url?.startsWith(site) == true }
        fileCallback?.onReceiveValue(verified?.let { arrayOf(it) })
        fileCallback = null
    }
    private val documents = Executors.newSingleThreadExecutor()
    private var importing: Pair<String,String>? = null
    private fun reply(token:String,data:JSONObject) {
        runOnUiThread {
            if(!isDestroyed && web.url?.startsWith(site)==true)
                web.evaluateJavascript("window.PaperPDF?.receive("+JSONObject.quote(token)+","+data.toString()+")",null)
        }
    }
    private fun paperTask(token:String,id:String,action:()->Unit) {
        documents.execute {
            try {
                action()
                reply(token,PaperFiles.status(this,id))
            } catch (e:Exception) {
                reply(token,JSONObject().put("error",if(e.message=="Storage full")"Storage is low" else "PDF unavailable"))
            }
        }
    }
    private val importPicker=registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        val request=importing
        importing=null
        if(request!=null){
            val (token,id)=request
            if(uri==null)reply(token,JSONObject().put("error","Import cancelled"))
            else paperTask(token,id){PaperFiles.importPdf(this,id,uri)}
        }
    }
    inner class Bridge {
        @JavascriptInterface fun acmReader(): Boolean = true
        @JavascriptInterface fun pdfRequest(token:String,op:String,id:String,url:String) {
            if(!PaperFiles.valid(id) || !token.matches(Regex("[0-9]{1,24}")))return
            runOnUiThread {
                if(isDestroyed || web.url?.startsWith(site)!=true)return@runOnUiThread
                when(op){
                    "acmRead" -> documents.execute {
                        try {
                            val key = url.substringBefore('@')
                            require(key.matches(Regex("""doi:10\.1145/\d+\.\d+""")))
                            val digest = java.security.MessageDigest.getInstance("SHA-256").digest(key.toByteArray())
                            require(digest.joinToString("") { "%02x".format(it) } == id)
                            val file = requireNotNull(PaperFiles.find(this@MainActivity,id)).second
                            val offset = url.substringAfter('@').toLong()
                            require(offset >= 0 && offset < file.length())
                            val bytes = ByteArray(minOf(196608L,file.length()-offset).toInt())
                            java.io.RandomAccessFile(file,"r").use { it.seek(offset); it.readFully(bytes) }
                            reply(token, JSONObject().put("chunk", android.util.Base64.encodeToString(bytes,android.util.Base64.NO_WRAP)))
                        } catch (_: Exception) {
                            reply(token,JSONObject().put("error","PDF unavailable"))
                        }
                    }
                    "check" -> paperTask(token,id){}
                    "save" -> paperTask(token,id){PaperFiles.download(this@MainActivity,id,url)}
                    "import" -> {
                        if(importing!=null)reply(token,JSONObject().put("error","Import in progress"))
                        else {
                            importing=token to id
                            try{importPicker.launch(arrayOf("application/pdf"))}
                            catch(e:Exception){importing=null;reply(token,JSONObject().put("error","No file picker"))}
                        }
                    }
                    "open" -> paperTask(token,id){
                        check(PaperFiles.find(this@MainActivity,id)!=null)
                        val source=Uri.parse("content://$packageName.papers/$id")
                        runOnUiThread {
                            try{startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(source,"application/pdf")
                                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))}
                            catch(e:Exception){android.widget.Toast.makeText(this@MainActivity,"Install a PDF viewer to read this file",android.widget.Toast.LENGTH_LONG).show()}
                        }
                    }
                    "remove" -> android.app.AlertDialog.Builder(this@MainActivity)
                        .setMessage("Delete this offline PDF from PaperInShot? Your notes will stay.")
                        .setPositiveButton("Delete"){_,_->paperTask(token,id){PaperFiles.find(this@MainActivity,id)?.second?.let { check(it.delete()) }}}
                        .setNegativeButton("Cancel"){_,_->paperTask(token,id){}}
                        .setOnCancelListener{paperTask(token,id){}}.show()
                }
            }
        }
        @JavascriptInterface fun alertsEnabled(): Boolean =
            alerts.getBoolean("enabled",false) && getSystemService(android.app.NotificationManager::class.java).areNotificationsEnabled()
        @JavascriptInterface fun alertOptions(options: String) {
            if(options.length<=150000)alerts.edit().putString("options",options).apply()
        }
        @JavascriptInterface fun toggleAlerts(on: Boolean) {
            runOnUiThread {
                if(web.url?.startsWith(site)!=true)return@runOnUiThread
                if(on && android.os.Build.VERSION.SDK_INT>=33 &&
                    checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED) {
                    allowAlerts.launch(android.Manifest.permission.POST_NOTIFICATIONS)
                } else {
                    JobAlerts.set(this@MainActivity,on)
                    web.evaluateJavascript("window.dispatchEvent(new Event('job-permission'))",null)
                }
            }
        }
        @JavascriptInterface fun saveSnapshot(json: String) {
            if (json.length > 3_000_000) return
            executor.execute {
                try {
                    val parsed = JSONObject(json)
                    val safe = JSONObject()
                    val keys = parsed.keys()
                    while (keys.hasNext()) {
                        val key = keys.next()
                        if (key == "jobs.saved" || key.startsWith("rr_") || key.startsWith("deck-") || key.startsWith("concept-")) {
                            safe.put(key, parsed.get(key))
                        }
                    }
                    val data = safe.toString()
                    if (lastWritten == data) return@execute
                    val local = File(filesDir, "paperinshot-backup.json")
                    local.writeText(data)
                    automaticBackupFile()?.let { if (!it.exists() || it.readText() != data) it.writeText(data) }
                    val folder = backupFolder()
                    if (folder == null) { lastWritten = data; return@execute }
                    val document = folder.findFile("paperinshot-backup.json")
                        ?: folder.createFile("application/json", "paperinshot-backup.json")
                        ?: return@execute
                    contentResolver.openOutputStream(document.uri, "wt")?.use {
                        it.write(data.toByteArray(Charsets.UTF_8))
                        lastWritten = data
                    }
                } catch (_: Exception) { }
            }
        }
        @JavascriptInterface fun openLatestApk() {
            runOnUiThread {
                val url = Uri.parse("https://github.com/bibek-cse/paper-inshort/releases/download/android-latest/PaperInShot.apk")
                try { startActivity(Intent(Intent.ACTION_VIEW, url)) } catch (_: Exception) { }
            }
        }
        @JavascriptInterface fun isBackupConfigured(): Boolean = prefs.contains("folder")
        @JavascriptInterface fun selectBackupFolder() {
            runOnUiThread { selectFolder.launch(null) }
        }
    }
    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        web = WebView(this)
        setContentView(web)
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.settings.cacheMode = WebSettings.LOAD_DEFAULT
        web.settings.databaseEnabled = true
        web.settings.allowFileAccess = false
        web.settings.allowContentAccess = false
        web.settings.setSupportMultipleWindows(false)
        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>,
                                           params: WebChromeClient.FileChooserParams): Boolean {
                if (view.url?.startsWith(site) != true || !params.acceptTypes.contains("application/pdf")) return false
                fileCallback?.onReceiveValue(null)
                fileCallback = callback
                pdfPicker.launch(arrayOf("application/pdf"))
                return true
            }
        }
        web.addJavascriptInterface(Bridge(), "PaperInShotNative")
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val u = request.url
                if (u.scheme == "https" && u.host == "bibek-cse.github.io" && u.path?.startsWith("/paper-inshort/") == true) return false
                try { startActivity(Intent(Intent.ACTION_VIEW, u)) } catch (_: Exception) { }
                return true
            }
            override fun onPageFinished(view: WebView, url: String) {
                if (!url.startsWith(site)) return
                when (Uri.parse(url).path) {
                    "/paper-inshort/classic.html" -> prefs.edit().putBoolean("classic", true).apply()
                    "/paper-inshort/", "/paper-inshort/index.html", "/paper-inshort/v2.html" -> prefs.edit().putBoolean("classic", false).apply()
                }
                view.evaluateJavascript("""(function(){const b=document.getElementById("downloadAndroid");if(b)b.remove();})()""", null)
                if (!restored) {
                    restored = true
                    executor.execute {
                        val backup = try {
                            val uri = prefs.getString("folder", null)?.let(Uri::parse)
                            val doc = if (uri != null) backupFolder()?.findFile("paperinshot-backup.json") else null
                            if (doc != null) contentResolver.openInputStream(doc.uri)?.bufferedReader()?.use { it.readText() }
                            else (automaticBackupFile()?.takeIf { it.exists() }
                                ?: File(filesDir, "paperinshot-backup.json").takeIf { it.exists() })?.readText()
                        } catch (_: Exception) { null }
                        if (backup != null && backup.length < 3_000_000) {
                            val encoded = JSONObject.quote(backup)
                            runOnUiThread {
                                web.evaluateJavascript("""(function(){try{const data=JSON.parse($encoded);let changed=false;for(const [k,v] of Object.entries(data)){if(localStorage.getItem(k)===null){localStorage.setItem(k,v);changed=true}}if(changed)location.reload()}catch(e){}})()""", null)
                            }
                        }
                    }
                }
                view.evaluateJavascript("""(function(){
                    if(window.PaperInShotBackup)return;
                    let lastSnapshot; const snapshot=()=>{let x={};for(let i=0;i<localStorage.length;i++){let k=localStorage.key(i);if(k==='jobs.saved'||k.startsWith('rr_')||k.startsWith('deck-')||k.startsWith('concept-'))x[k]=localStorage.getItem(k)}return JSON.stringify(x)};
                    window.PaperInShotBackup={sync:(force=false)=>{const s=snapshot();if(force||s!==lastSnapshot){lastSnapshot=s;PaperInShotNative.saveSnapshot(s)}},chooseFolder:()=>PaperInShotNative.selectBackupFolder()};
                    window.addEventListener('online',()=>window.PaperInShotBackup.sync());
                    window.addEventListener('visibilitychange',()=>{if(!document.hidden)window.PaperInShotBackup.sync()});
                    window.addEventListener('storage',()=>window.PaperInShotBackup.sync());
                    window.PaperInShotBackup.sync();setInterval(()=>window.PaperInShotBackup.sync(),15000);
                })()""", null)
            }
        }
        try { connectivity.registerDefaultNetworkCallback(networkCallback) } catch (_: Exception) { }
        val entry = if (prefs.getBoolean("classic", false)) site + "classic.html" else site
        web.loadUrl(if (intent.getBooleanExtra("jobs",false)) entry + "#jobs" else entry)
    }
    override fun onResume() {
        super.onResume()
        foreground = true
        if (::web.isInitialized) web.evaluateJavascript("window.PaperInShotBackup?.sync(); window.PaperInShotRefresh?.()", null)
    }
    @Deprecated("Deprecated in Java")
    override fun onBackPressed() { if (web.canGoBack()) web.goBack() else super.onBackPressed() }
    override fun onPause() { foreground = false; super.onPause() }
    override fun onDestroy() {
        try { connectivity.unregisterNetworkCallback(networkCallback) } catch (_: Exception) { }
        fileCallback?.onReceiveValue(null)
        fileCallback = null
        web.destroy()
        documents.shutdownNow()
        executor.shutdown()
        super.onDestroy()
    }
}
