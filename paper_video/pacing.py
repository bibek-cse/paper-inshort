"""Cheap scheduling checks, also used immediately before live uploads."""
from datetime import datetime, timedelta, timezone
from pathlib import Path
import json, os, time

IST = timezone(timedelta(hours=5, minutes=30))
DAY = 86400
RETRY = 3*3600   # YouTube counts uploads over a rolling 24 hours, so places free up one by one. A full day of rest misses them.
MINIMUM, MAXIMUM = 2, 2   # paper sets a day, three videos each: at most 6 public uploads. With the 3 of the single Short job that is 9, and YouTube refuses the 11th in 24 hours.

def paced():
    """Runs of the timetable and of Clock spread the uploads over the day. A run started by hand does not wait for its hour."""
    return os.environ.get('GITHUB_EVENT_NAME') != 'workflow_dispatch' or os.getenv('PACED') == 'true'

def daily(state, now):
    today = datetime.fromtimestamp(now, IST).date()
    prev = state.get('daily', {})
    if prev.get('date') == today.isoformat():
        prev['target'] = min(MAXIMUM, prev['target'])
        return prev
    target = MINIMUM
    if prev.get('date') == (today - timedelta(days=1)).isoformat():
        target = prev['target']
        if prev.get('limited'):
            target = MINIMUM
        elif len(prev['finished']) >= target:
            target = min(MAXIMUM, target+1)
        else:
            target = min(MAXIMUM, max(MINIMUM, target-1))
    state['daily'] = dict(date=today.isoformat(),target=target,finished=[],uploads=0)
    return state['daily']

def allowed(state, now, scheduled=True):
    d = daily(state, now)
    count, target = d['uploads'], d['target']
    limit = target*3
    if os.getenv('YT_PER_DAY') == '0' or os.getenv('YT_SERIES_PAUSED') == '1':
        return False, 'Publishing paused'
    if state.get('cooldown',0) > now:
        return False, 'YouTube cooldown until '+datetime.fromtimestamp(state['cooldown'], IST).strftime('%Y-%m-%d %H:%M IST')
    if count >= limit or len(d['finished']) >= target:
        return False, 'Daily target reached'
    if sum(t>now-DAY for t in state.get('recent',[])) >= MAXIMUM*3:
        return False, 'Rolling 24-hour ceiling reached'
    # Spread one upload per eligible hour. Missed slots can catch up, never in a burst.
    hour = datetime.fromtimestamp(now, IST).hour
    if scheduled and count >= 1 + hour*limit//24:
        return False, 'Waiting for next slot'
    return True, 'Ready'

def record(state,sid,kind,now):
    d = daily(state, now)
    d['uploads'] += 1
    if kind == 'teaser' and sid not in d['finished']:
        d['finished'].append(sid)
    state['recent'] = [t for t in state.get('recent',[]) if t>now-DAY]+[now]
    if kind == 'full':
        state['full_times'] = [t for t in state.get('full_times',[]) if t>now-DAY]+[now]

def report(state,now,scheduled=True):
    ready, reason = allowed(state,now,scheduled)
    d = state['daily']
    text = (f"{d['date']} IST · {len(d['finished'])}/{d['target']} paper sets · "
            f"{d['uploads']}/{3*d['target']} uploads · {reason}")
    print(text)
    if os.getenv('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'],'a') as f:
            print(text+'\n',file=f)
    return ready

if __name__ == '__main__':
    file = Path('yt-state/paper-videos.json')
    state = json.loads(file.read_text()) if file.exists() else {}
    ready = report(state, int(time.time()), paced())
    if os.getenv('GITHUB_OUTPUT'):
        with open(os.environ['GITHUB_OUTPUT'],'a') as f:
            print('ready='+str(ready).lower(),file=f)
