# PaperInShort video series

The scheduled job uses the English recordings and timestamps on the reels branch. It chooses one missing format per slot and starts with ForgeryGPT. After ForgeryGPT, unfinished sets have priority. For new sets the queue alternates oldest and newest eligible feed entries, advancing only on a recorded full upload. A new paper normally gets a landscape explainer, the full-length Short of the app, then a vertical teaser. The Shorts wait for the full video to finish processing and become public. Existing recorded Shorts count as the educational upload. Entries previously held or removed are skipped to avoid reposting them.

Full videos use the app research record, the original PDF, and a separate narration by Diya, shared with the owner's own voice ([MY-VOICE.md](MY-VOICE.md)). They are edited as a documentary, see below. Their length follows the technical script. The second video is the short of the app, uncut (`whole_short.py`, about 2.5 minutes). It is filmed and titled by the uploader of the app and written into `youtube.json`, so the app plays it from YouTube and the single Short job does not post it again. Papers whose app short tells the whole story (`w` in reels.json) come first; for the others the Short waits until the story is complete. The teaser trims the recording to 32 seconds. The standalone single Short job remains manual.

## Technical walkthrough

Before publishing, the queue checks that the saved story matches the rendered paper, narrator, required chapters and original architecture scene. The full cut verifies the arXiv title, figure reuse status and a captioned architecture region before rendering. Its script covers the problem and gap, method, original figure, training objective, experimental evidence, ablations, limits and conclusion. For ForgeryGPT the reviewed script is tied to version 4 and the corresponding tables.

For other papers `story.py` writes the script. The base is the checked story of the app: each line comes with a sentence of the paper, and that sentence has to be found again in the PDF, otherwise the line is left out. A film needs at least the question, problem, idea, architecture, results and weak spot. Then the larger model (`LLM_MODEL`) adds scenes on training, ablations, test setup, objective, robustness and data flow, one at a time and for at most 35 minutes. It names the number of a printed sentence as proof instead of copying it. A scene is dropped when a number is not on the cited page, a name is not in the paper, or the words stray from the paper. A second question to the model checks every sentence, and unsupported ones are cut. The film never depends on these scenes: without them it is about two and a half to three minutes long. This is not semantic peer review. Inspect the preview for technical correctness.

Missing source material, unsupported licenses or figures, and rejected evidence are deferred for seven days in the queue's review field. A deferred paper does not publish a substitute diagram. Missing narration or rendering errors fail the run and defer the affected paper for a day. Strict requirements can reduce the number of eligible papers. Preview artifacts include the narrated script, chapter times and evidence. The technical verification workflow renders ForgeryGPT without YouTube access.

## Documentary edit

The full video is one moving camera over the original PDF pages, which lie side by side on a dark desk.

- `focus.py` splits the narration into spoken ideas and finds the printed place for each one: a passage, a table row and cell, an equation, or a labelled part of the architecture figure. Labels inside picture figures are read with Tesseract. A number is ringed only when exactly one printed cell fits. Otherwise the camera shows the wider passage, table or figure and marks nothing.
- `cinema.py` draws the film with Skia at 1080p and 30 frames a second: flights between pages, a marker on the words, a pen ring on the numbers, and the explanation beside the page word by word. The film is cut into pieces that are drawn in parallel.
- `score.py` puts Sneaky Snitch far under the voice. If the music file is missing, the film has narration only and the description leaves out the credit.
- A new act gets a title card in a 1.7 second pause. A subject that returns later does not reopen an old act.
- `*.story.json` lists every shot with its page, box and marked numbers, so the edit can be checked without watching it.

The teaser keeps its own vertical design in `scene.html`. The full-length Short looks like the player of the app.

## Controls

Open Actions → PaperInShort · three videos per paper → Run workflow on main. Preview generates all three MP4s, or the one chosen under format, and descriptions in a seven-day artifact without YouTube access. Publish uploads one missing format. Leave the paper ID blank for automatic selection. The queue checks at minute 11 of each UTC hour (minute 41 in India). GitHub may delay or skip runs. Each slot uploads at most one missing video. Set the repository variable YT_SERIES_PAUSED to 1 to pause publishing. The legacy YT_PER_DAY value 0 also pauses the queue. Positive legacy values are superseded by the adaptive paper target.

## Daily targets

Days follow Asia/Kolkata. The series posts at most 2 paper sets (6 public uploads) a day, about one every four hours, and never more than 6 in any 24 hours. The single Short job posts at most 3 a day (`YT_PER_DAY` in youtube.yml). Together that is 9: YouTube refused the 11th upload in 24 hours on 29 and 30 December 2026. A quota response pauses the series for 3 hours, because YouTube counts uploads over a rolling 24 hours and places free up one by one. A completed set is counted when its teaser is uploaded. Incomplete sets are prioritized. Only the first three full videos per rolling day request subscriber notifications. YouTube controls actual delivery, eligibility and account limits.

GitHub skips many scheduled runs, so the Clock workflow starts the series when its last run is an hour old. These runs keep to the same timetable.

The hourly check records progress and cooldown in the GitHub run summary. If no slot is available, the workflow skips expensive media setup. Push events check the budget without publishing. For maintenance, check failed runs, the active channel connection, available recordings, and the latest paper-videos.json. GitHub may disable scheduled Actions in an inactive public repository.

A new upload uses the existing channel connection and checks the exact channel ID. Both Shorts include the matching full video URL in their descriptions. To add a clickable Related Video below the Short, open the Studio edit shortcut in the run summary, select the indicated full video and save. Studio requires advanced features.

## Recovery

The youtube branch stores paper-videos.json alongside the previous youtube.json. Each paper has separate full, education and teaser video IDs. A pending marker is pushed before uploading. If a run stops after an upload, the next run checks the last 50 uploads for its unique description marker. If no match is found it leaves that paper on hold for review. Check Studio before clearing any pending entry. A quota response pauses the queue for 3 hours and leaves the format unposted. Failed renders defer that paper for one day.

Run python paper_video/test_series.py for local queue tests. Use the preview workflow for a full media check.
