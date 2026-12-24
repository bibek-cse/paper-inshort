package io.github.bibekcse.paperinshot

import android.app.*
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.work.*
import org.json.JSONObject
import java.net.URL
import java.time.LocalDate
import java.util.concurrent.TimeUnit

class JobAlerts(context: Context, params: WorkerParameters) : Worker(context, params) {
    companion object {
        const val STORE = "opportunityAlerts"
        const val CHANNEL = "research_jobs"
        private const val FEED = "https://raw.githubusercontent.com/bibek-cse/paper-inshort/main/data/jobs.json"
        fun set(context: Context, enabled: Boolean) {
            val prefs = context.getSharedPreferences(STORE,Context.MODE_PRIVATE)
            prefs.edit().putBoolean("enabled",enabled).apply()
            val manager = WorkManager.getInstance(context)
            if (!enabled) {
                manager.cancelUniqueWork(CHANNEL)
                return
            }
            val request = PeriodicWorkRequestBuilder<JobAlerts>(6,TimeUnit.HOURS)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .build()
            manager.enqueueUniquePeriodicWork(CHANNEL,ExistingPeriodicWorkPolicy.KEEP,request)
        }
    }

    override fun doWork(): Result {
        val ctx = applicationContext
        val prefs = ctx.getSharedPreferences(STORE,Context.MODE_PRIVATE)
        if (!prefs.getBoolean("enabled",false)) return Result.success()
        val notifications = ctx.getSystemService(NotificationManager::class.java)
        if (!notifications.areNotificationsEnabled()) return Result.success()
        return try {
            val connection = URL(FEED).openConnection().apply { connectTimeout=12000; readTimeout=18000 }
            val rows = JSONObject(connection.getInputStream().bufferedReader().use { it.readText() }).getJSONArray("items")
            val config = JSONObject(prefs.getString("options","{}") ?: "{}")
            val keys = config.optString("keys").lowercase().split(",").map { it.trim() }.filter { it.length >= 2 }
            val gate = config.optString("gate")
            val old = prefs.getStringSet("known",emptySet()).orEmpty()
            val current = mutableSetOf<String>()
            val today = LocalDate.now()
            val saved = config.optJSONArray("saved")
            val watch = (0 until (saved?.length() ?: 0)).map { saved!!.getString(it) }.toSet()
            var fresh = 0
            var due = 0
            for (i in 0 until rows.length()) {
                val row = rows.getJSONObject(i)
                val url = row.getString("url")
                val end = row.optString("end")
                val date = runCatching { LocalDate.parse(end) }.getOrNull()
                if (date != null && date.isBefore(today)) continue
                current.add(url)
                if (url in watch && date != null && date in listOf(today.plusDays(1),today.plusDays(3),today.plusDays(7))) {
                    val reminder = "$url|$today|$end"
                    if (current.add(reminder) && reminder !in old) due++
                }
                if (url in old || old.isEmpty()) continue
                if (gate=="No GATE stated" && row.optString("gate")!="No GATE") continue
                if (gate=="Hide GATE routes" && row.optString("gate")=="GATE route") continue
                val text = listOf("title","org","context","evidence").joinToString(" ") { row.optString(it) }.lowercase()
                if (keys.any { text.contains(it) }) fresh++
            }
            if (isStopped || !prefs.getBoolean("enabled",false)) return Result.success()
            if (fresh+due > 0) {
                notifications.createNotificationChannel(NotificationChannel(CHANNEL,"Research opportunities",NotificationManager.IMPORTANCE_DEFAULT))
                val intent = Intent(ctx,MainActivity::class.java).putExtra("jobs",true)
                    .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                val tap = PendingIntent.getActivity(ctx,12,intent,PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
                val body = listOfNotNull(if(fresh>0) "$fresh new keyword matches" else null,
                    if(due>0) "$due saved deadlines approaching" else null).joinToString(" · ")
                notifications.notify(731, NotificationCompat.Builder(ctx,CHANNEL)
                    .setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle("PaperInShot Jobs")
                    .setContentText(body).setAutoCancel(true).setContentIntent(tap).build())
            }
            if(current.isNotEmpty())prefs.edit().putStringSet("known",current).apply()
            Result.success()
        } catch (_: Exception) { if(runAttemptCount<3) Result.retry() else Result.failure() }
    }
}
