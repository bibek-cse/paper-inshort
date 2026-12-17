package io.github.bibekcse.paperinshot

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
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
    private var lastWritten: String? = null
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
            web.evaluateJavascript("window.PaperInShotBackup && window.PaperInShotBackup.sync()", null)
        }
    }
    inner class Bridge {
        @JavascriptInterface fun saveSnapshot(json: String) {
            if (json.length > 3_000_000) return
            executor.execute {
                try {
                    val parsed = JSONObject(json)
                    val safe = JSONObject()
                    val keys = parsed.keys()
                    while (keys.hasNext()) {
                        val key = keys.next()
                        if (key.startsWith("rr_") || key.startsWith("deck-") || key.startsWith("concept-")) {
                            safe.put(key, parsed.get(key))
                        }
                    }
                    val data = safe.toString()
                    val local = File(filesDir, "paperinshot-backup.json")
                    local.writeText(data)
                    val folder = backupFolder() ?: return@execute
                    if (lastWritten == data) return@execute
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
        web.settings.allowFileAccess = false
        web.settings.allowContentAccess = false
        web.settings.setSupportMultipleWindows(false)
        web.webChromeClient = WebChromeClient()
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
                view.evaluateJavascript("""(function(){const b=document.getElementById("downloadAndroid");if(b)b.remove();})()""", null)
                if (!restored) {
                    restored = true
                    executor.execute {
                        val backup = try {
                            val uri = prefs.getString("folder", null)?.let(Uri::parse)
                            val doc = if (uri != null) backupFolder()?.findFile("paperinshot-backup.json") else null
                            if (doc != null) contentResolver.openInputStream(doc.uri)?.bufferedReader()?.use { it.readText() }
                            else File(filesDir, "paperinshot-backup.json").takeIf { it.exists() }?.readText()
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
                    const snapshot=()=>{let x={};for(let i=0;i<localStorage.length;i++){let k=localStorage.key(i);if(k.startsWith('rr_')||k.startsWith('deck-')||k.startsWith('concept-'))x[k]=localStorage.getItem(k)}return JSON.stringify(x)};
                    window.PaperInShotBackup={sync:()=>PaperInShotNative.saveSnapshot(snapshot()),chooseFolder:()=>PaperInShotNative.selectBackupFolder()};
                    const b=document.createElement('button');b.textContent='Set backup folder';b.setAttribute('aria-label','Choose SD card backup folder');b.style.cssText='position:fixed;right:12px;bottom:16px;z-index:99999;background:#19345a;color:white;border:1px solid #7b9aca;border-radius:20px;padding:10px 14px;font-size:12px';b.onclick=()=>window.PaperInShotBackup.chooseFolder();if(!PaperInShotNative.isBackupConfigured())document.body.appendChild(b);
                    window.addEventListener('online',()=>window.PaperInShotBackup.sync());
                    window.addEventListener('visibilitychange',()=>{if(!document.hidden)window.PaperInShotBackup.sync()});
                    window.addEventListener('storage',()=>window.PaperInShotBackup.sync());
                    window.PaperInShotBackup.sync();setInterval(()=>window.PaperInShotBackup.sync(),15000);
                })()""", null)
            }
        }
        web.loadUrl(site)
    }
    override fun onResume() {
        super.onResume()
        if (::web.isInitialized) web.evaluateJavascript("window.PaperInShotBackup?.sync()", null)
    }
    @Deprecated("Deprecated in Java")
    override fun onBackPressed() { if (web.canGoBack()) web.goBack() else super.onBackPressed() }
    override fun onDestroy() { web.destroy(); executor.shutdown(); super.onDestroy() }
}
