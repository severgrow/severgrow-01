"""The sound list: the exact time of every change and big moment, from the same clock that made the film.   cues.py > list.txt"""
from timeline import BACK_FROM, BEATS, COUNTS, FRAMES, PANEL_IN, PANEL_OUT, PLAN, TURN, beat, rewind
MELT, HIT, SOFT = 'MELT', 'HIT ', '    '
NAME = {'hook': "Film starts on today's game", 'first': 'Day 1: the first board. Caption "First board."', 'fire': 'Day 2: moss against fire', 'turn': 'Day 4: first tree and volcano', 'bare': 'Day 5 bug: page with no styling. Caption "Oops."',
        'name': 'Day 6: caption "It becomes FUTASAKU."', 'led': 'Day 8: the LED display', 'paint': 'Day 11: the painted lava look', 'online': 'Day 14: caption "Online."', 'planet': 'Day 35: the planet', 'egg': 'Day 35 bug: the planet is an egg. Caption "Oops again."',
        'forest': 'Day 45: moss tree against lava volcano', 'later': 'Counters start racing to today (day 55)', 'later2': 'Day 83', 'now': "Today's game", 'end': 'End card: FUTASAKU'}
# moments inside a shot: (shot, film pictures after its beat, kind, what)
IN = [('hook', 35, HIT, 'Big hit: the lava network is cut'), ('hook', 47, SOFT, 'Second knock'), ('hook', 54, SOFT, 'Lava tiles burn away one after another'),
      ('first', 70, SOFT, 'A move is picked'), ('first', 140, HIT, 'Move played, purple tiles cut off'), ('fire', 84, SOFT, 'Move confirmed'), ('fire', 131, HIT, 'Cut: fire tiles go out'),
      ('turn', 194, SOFT, 'Tiles land'), ('turn', 235, HIT, 'Cut: 5 tiles cut off'), ('name', 126, SOFT, 'Tile lands'), ('name', 158, HIT, 'Cut: 4 tiles cut off'), ('led', 80, SOFT, 'Tiles land one by one'), ('led', 120, HIT, 'Cut'),
      ('paint', 95, SOFT, 'Bomb lands on the lava'), ('paint', 112, HIT, 'Explosion, lava goes dark'), ('forest', 69, HIT, 'Cut: shockwave'), ('forest', 82, SOFT, 'Second knock'), ('forest', 96, SOFT, 'Lava tiles burn away'),
      ('now', 181, SOFT, 'The last move is played'), ('now', 197, SOFT, 'Moss tile 1 lands'), ('now', 216, SOFT, 'Moss tile 2 lands'), ('now', 234, SOFT, 'Moss tile 3 lands'), ('now', 263, HIT, 'THE CUT: biggest hit of the film'), ('now', 276, SOFT, 'Second knock'), ('now', 288, SOFT, 'Lava tiles burn away'),
      ('now', 339, SOFT, 'The board dims, the game is over'), ('now', 391, SOFT, 'The volcano goes out'), ('now', 470, HIT, 'The display says WIN'), ('now', 480, SOFT, 'Moss grows over the whole screen (full about 1 s later): one long rising sound')]
def lines():
    at = {n: beat(b) for n, b, *_ in PLAN}; out = [(at[n], MELT if at[n] else '    ', NAME[n]) for n in at] + [(at[n] + f, kind, what) for n, f, kind, what in IN]
    out += [(PANEL_IN, SOFT, 'Counter panel starts sliding in (lands 0.55 s later)'), (beat(BACK_FROM), HIT, 'REWIND starts: one soft tick per step'), (PANEL_OUT, SOFT, 'Counter panel slides away (gone 0.65 s later)'), (at['turn'] + TURN[0], SOFT, 'Board starts to turn'), (at['turn'] + TURN[1], SOFT, 'Board stops turning'),
            (beat(82), HIT, 'Counters land on day 92, commit 2717'), (at['end'] + 26, SOFT, 'Line draws in'), (at['end'] + 40, SOFT, '"Small board. Big decisions."'), (at['end'] + 74, SOFT, 'futasaku.com')]
    return sorted(out, key=lambda x: (x[0], x[1] != MELT))
if __name__ == '__main__':
    print(f'''FUTASAKU TIME-LAPSE: SOUND LIST

Both videos use the same times. Length {FRAMES / 60:.3f} s, 60 pictures a second.
Tempo 96 BPM: one beat = 0.625 s, one bar = 2.5 s, first beat at 0.000. {BEATS // 4} bars.

MELT = one version melts into the next. The time is the middle of the melt and always sits on a beat.
       It starts about 0.35 s earlier and ends 0.35 s later, so use a soft swell, not a hard hit.
HIT  = put a strong sound here.   No label = a small sound.

  TIME   PICTURE  BEAT
  (sec)   number   no.''')
    bar = None
    for f, kind, what in lines():
        if int(f / 150 + .01) != bar: bar = int(f / 150 + .01); print(f'\n  --- bar {bar + 1} ---')
        b = f / 37.5; near = round(b * 4) / 4; print(f'{f / 60:7.3f}   {f:5d}  {near + 1 if abs(b - near) < .03 else b + 1:6.2f}   {kind} {what}')
    print('\n\nEVERY STEP OF THE REWIND\n'); [print(f'{f / 60:7.3f}   {f:5d}   day {COUNTS[n][0]:2d}') for f, n in rewind()]
    print(f'{beat(12) / 60:7.3f}   {beat(12):5d}   day  1, the first board')
    print('\nThe online shot is a real two-player match, filmed once for each video, so its small tile\nsounds differ between the two. Use one soft sound there.')
