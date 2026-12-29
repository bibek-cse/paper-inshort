# PaperInShort video series

The scheduled job uses the English recordings and timestamps on the reels branch. It chooses one missing format per slot and starts with ForgeryGPT. A new paper normally gets a landscape explainer, a vertical educational Short, then a vertical teaser. The Shorts wait for the full video to finish processing and become public. Existing recorded Shorts count as the educational upload. Entries previously held or removed are skipped to avoid reposting them.

The renderer selects complete sentences close to 110, 52 and 32 seconds. Timing varies with the narration. It uses licensed original figures when available, with text or reported data as a fallback. The app's lower caption style highlights the active word. Only English paper recordings are eligible. The previous standalone workflow remains available for manual use.

## Controls

Open Actions → PaperInShort · three videos per paper → Run workflow on main. Preview generates all three MP4s and descriptions in a seven-day artifact without YouTube access. Publish uploads one missing format. Leave the paper ID blank for automatic selection. Set YT_PER_DAY to 0 to pause, or a positive rolling 24-hour cap. The schedule runs at 01:23, 10:23 and 19:23 UTC. Runs can start late.

A new upload uses the existing channel connection and checks the exact channel ID. Both Shorts include the matching full video URL in their descriptions. To add a clickable Related Video below the Short, open the Studio edit shortcut in the run summary, select the indicated full video and save. Studio requires advanced features.

## Recovery

The youtube branch stores paper-videos.json alongside the previous youtube.json. Each paper has separate full, education and teaser video IDs. A pending marker is pushed before uploading. If a run stops after an upload, the next run checks the last 50 uploads for its unique description marker. If no match is found it leaves that paper on hold for review. Check Studio before clearing any pending entry. A quota response pauses the queue for six hours and leaves the format unposted. Failed renders defer that paper for one day.

Run python paper_video/test_series.py for local queue tests. Use the preview workflow for a full media check.
