# PaperInShort video series

The scheduled job uses the English recordings and timestamps on the reels branch. It chooses one missing format per slot and starts with ForgeryGPT. After ForgeryGPT, unfinished sets have priority. For new sets the queue alternates oldest and newest eligible feed entries, advancing only on a recorded full upload. A new paper normally gets a landscape explainer, a vertical educational Short, then a vertical teaser. The Shorts wait for the full video to finish processing and become public. Existing recorded Shorts count as the educational upload. Entries previously held or removed are skipped to avoid reposting them.

Full videos use the app research record, the original PDF, and a separate Emma narration. Their length follows the technical script. The two Shorts retain the original timed app narration and target 52 and 32 seconds. Only the Shorts trim the original recording. The standalone single Short job remains manual.

## Technical walkthrough

Before publishing, the queue checks that the saved story matches the rendered paper, Emma voice, required chapters and original architecture scene. The full cut verifies the arXiv title, figure reuse status and a captioned architecture region before rendering. Its script covers the problem and gap, method, original figure, training objective, experimental evidence, ablations, limits and conclusion. For ForgeryGPT the reviewed script is tied to version 4 and the corresponding tables. Other papers use a local Qwen writer on the runner. It receives the app lines, supporting data, and ranked PDF passages. The workflow checks supporting fragments and numeric literals against cited pages. This is not semantic peer review. Inspect the preview for technical correctness.

Missing source material, unsupported licenses or figures, and rejected evidence are deferred for seven days in the queue's review field. A deferred paper does not publish a substitute diagram. Missing narration or rendering errors fail the run and defer the affected paper for a day. Strict requirements can reduce the number of eligible papers. Preview artifacts include the narrated script, chapter times and evidence. The technical verification workflow renders ForgeryGPT without YouTube access.

## Controls

Open Actions → PaperInShort · three videos per paper → Run workflow on main. Preview generates all three MP4s and descriptions in a seven-day artifact without YouTube access. Publish uploads one missing format. Leave the paper ID blank for automatic selection. The queue checks at minute 11 of each UTC hour (minute 41 in India). GitHub may delay or skip runs. Each slot uploads at most one missing video. Set the repository variable YT_SERIES_PAUSED to 1 to pause publishing. The legacy YT_PER_DAY value 0 also pauses the queue. Positive legacy values are superseded by the adaptive paper target.

## Daily targets

Days follow Asia/Kolkata. The queue starts with 4 paper sets (12 uploads). A day that meets its target raises the next target by one set, up to 7 sets (21 uploads). A missed target reduces it by one, with a floor of 4. A quota response resets the next target to 4. A completed set is counted when its teaser is uploaded after the full video and educational Short. Incomplete sets are prioritized. A previous educational Short can satisfy that part of a set. A rolling ceiling of 21 series uploads applies across midnight. Only the first three full videos per rolling day request subscriber notifications. YouTube controls actual delivery, eligibility and account limits.

The hourly check records progress and cooldown in the GitHub run summary. If no slot is available, the workflow skips expensive media setup. Push events check the budget without publishing. For maintenance, check failed runs, the active channel connection, available recordings, and the latest paper-videos.json. GitHub may disable scheduled Actions in an inactive public repository.

A new upload uses the existing channel connection and checks the exact channel ID. Both Shorts include the matching full video URL in their descriptions. To add a clickable Related Video below the Short, open the Studio edit shortcut in the run summary, select the indicated full video and save. Studio requires advanced features.

## Recovery

The youtube branch stores paper-videos.json alongside the previous youtube.json. Each paper has separate full, education and teaser video IDs. A pending marker is pushed before uploading. If a run stops after an upload, the next run checks the last 50 uploads for its unique description marker. If no match is found it leaves that paper on hold for review. Check Studio before clearing any pending entry. A quota response pauses the queue for 24 hours and leaves the format unposted. Failed renders defer that paper for one day.

Run python paper_video/test_series.py for local queue tests. Use the preview workflow for a full media check.
