# My voice and Diya

The full videos and the Shorts can be read by two people: the owner of the channel, in a clone of his own voice, and Diya. The speaker changes with the parts of the paper.

| Part | Voice |
|---|---|
| Question and overview | Owner |
| Problem and gap | Diya |
| Idea and architecture | Owner |
| Tables and results | Diya |
| What is new | Owner |
| Limits | Diya |
| Last line | Owner |

A paper that leaves a part out, or a full video with more parts, keeps alternating in the same way. In a full video he reads at most 340 words, because one minute of his voice takes about a quarter of an hour to make.

## Switch it on

[Add a repository secret](https://github.com/bibek-cse/paper-inshort/settings/secrets/actions/new) with the name `VOICE_REFERENCE`. Value: the whole text that starts with `NIS1:`, the same as in NewsInShorts. Without it, Diya reads everything. To switch the voice off, delete the secret.

- **Shorts:** the workflow *My voice* records the finished shorts again, the next ones for YouTube first. The app and YouTube use the same recording.
- **Full videos:** *PaperInShort · three videos per paper* makes them in both voices. To look at one first, run it with *preview*.

## Good to know

- This repository is public, so the sample is only in the secret. The model gets the sample and the sentences, and none of the keys.
- Every line carries a [Perth](https://github.com/resemble-ai/Perth) watermark, is compared with the sample, and is checked by a speech recogniser. A line that fails three times is read by Diya.
- The description says "Voice by Diya and PaperInShort". These videos are marked as altered or synthetic content on YouTube.
