# PaperInShot for Android

This native Android WebView wrapper opens the existing PaperInShot site and backs up selected localStorage data to app-private storage. Users can tap **Backup to SD card** to select an external/SD-card folder using Android's Storage Access Framework. A backup is then attempted every 15 seconds while the app is running. Existing backups are restored for missing localStorage keys on launch.

## Build
Open `android-app` in Android Studio (JDK 17, Android SDK 35), sync Gradle, and build the APK. Alternatively use `gradle assembleDebug` with Gradle 8.9+ installed. The GitHub workflow builds a debug APK as an Actions artifact.

## Important limitations
- The app requires network connectivity to load new pages; offline behavior depends on the website's service worker.
- Android requires the user to select a folder; an app cannot silently pick arbitrary SD-card paths.
- Backups run only while the app process is active, not while the phone is off or the app is force-stopped.
- The backup contains selected localStorage keys, not IndexedDB, CacheStorage, or downloaded PDF/image files.
- Restoring fills missing keys and does not overwrite existing browser values. Do not treat this as multi-device synchronization.
- The WebView JavaScript bridge must only be exposed to the trusted GitHub Pages origin. External links open in the system browser.
- This is an initial Android implementation and has not yet been device-tested.

### Job alerts (1.1)
Open Jobs → My filters → Job alerts and allow notifications. Android periodically
checks the public feed on a connected device, approximately every six hours.
The first scan establishes a baseline. Later scans notify on new keyword matches
subject to the GATE preference, plus saved deadlines 7, 3 and 1 day away. Android
can delay delivery. Age and qualification checks remain in the Jobs screen.
Saved job URLs are included in backups. The birth date is not backed up.
