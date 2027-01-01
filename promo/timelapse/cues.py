"""The sound list: the exact time of every cut and big moment, from the same clock that made the film.   cues.py > list.txt"""
from timeline import PLAN, SHOT, beat, stack
CUT, HIT, SOFT = 'CUT ', 'HIT ', '    '
NAME = {'1': "Film starts on today's game", '2': 'FREEZE. Counter panel slides down', '3': 'Cut to black. Day 1, commit 1', '4': 'First board (Mycelium)', '5': 'Severgrow, white page', '6': 'Moss against fire', '7': 'Drawing a line with a finger',
        '8': 'First tree and volcano', '9': 'The board turns', '10': 'Bug: page with no styling', '11': 'The painted lava look', '12': 'Bug: nine numbers on every stone', '13': 'Bug: the planet is an egg', '14': 'It becomes FUTASAKU',
        '15': 'Fruit becomes Bomb', '16': 'The LED machine look', '17': 'Online: first player', '18': 'Campaign level 50', '19': 'The planet', '20': 'Moss tree vs lava volcano', '21': 'Rapid stack begins', '22': 'NOW. Counters vanish', '25': 'End card. FUTASAKU appears'}
# moments inside a shot: (shot, film pictures after the cut, kind, what)
IN = [('1', 21, HIT, 'Big hit: the lava network is cut'), ('1', 33, SOFT, 'Second knock'), ('1', 40, SOFT, 'Lava tiles burn away one after another, until 1.08'), ('2', 16, SOFT, 'Counters start spinning back'), ('2', 66, HIT, 'Counters stop on day 1, commit 1'),
      ('3', 6, SOFT, 'Typing starts'), ('3', 80, SOFT, 'Typing ends'), ('5', 37, SOFT, 'A move is picked'), ('5', 75, HIT, 'Move played, tiles change'),
      ('6', 8, SOFT, 'Button: spots light up'), ('6', 36, SOFT, 'Spot chosen'), ('6', 66, SOFT, 'Move confirmed'), ('6', 74, HIT, 'Tiles land'), ('6', 113, HIT, '"Cut off 4!": fire tiles go out'),
      ('7', 14, SOFT, 'Finger starts drawing the line'), ('7', 76, SOFT, 'Finger lets go'), ('7', 112, SOFT, 'Line confirmed, tiles grow'), ('8', 28, SOFT, 'Move played, tiles land'), ('8', 60, HIT, 'Cut: shockwave, 3 tiles cut off'),
      ('9', 9, SOFT, 'Board starts to turn'), ('9', 39, SOFT, 'Board stops turning'), ('9', 74, HIT, 'Tiles land'), ('9', 115, HIT, 'Cut: shockwave, 5 tiles cut off'), ('11', 30, SOFT, 'Bomb lands on the lava'), ('11', 47, HIT, 'Explosion, lava goes dark'),
      ('14', 64, SOFT, 'Move played'), ('14', 78, SOFT, 'Tile lands, +1'), ('14', 110, HIT, 'Cut: 4 tiles cut off'), ('15', 10, SOFT, 'Bomb thrown'), ('15', 37, HIT, 'Bomb goes off'), ('15', 62, SOFT, '4 tiles cut off'),
      ('16', 19, SOFT, 'Tiles land one by one'), ('16', 59, HIT, 'Cut: shockwave'), ('17', 75, CUT, 'Online: second player'), ('18', 37, CUT, 'Campaign level 60'), ('18', 75, CUT, 'Campaign level 70'), ('20', 11, HIT, 'Hit: lava network cut'), ('20', 38, SOFT, 'Lava tiles burn away'),
      ('22', 39, SOFT, 'Last move is played'), ('22', 46, SOFT, 'Moss tile 1 lands'), ('22', 65, SOFT, 'Moss tile 2 lands'), ('22', 83, SOFT, 'Moss tile 3 lands'), ('22', 112, HIT, 'THE CUT: biggest hit of the film'), ('22', 125, SOFT, 'Second knock'), ('22', 137, SOFT, 'Lava tiles burn away, until 44.95'),
      ('22', 188, HIT, 'WIN: the board dims'), ('22', 240, SOFT, 'The volcano goes out'), ('25', 12, SOFT, 'Line draws in'), ('25', 20, SOFT, '"Small board. Big decisions."'), ('25', 37, SOFT, 'futasaku.com')]
def lines():
    at = {n: beat(b) for n, b, _ in PLAN}; out = [(at[n], CUT, NAME[n]) for n in at] + [(at[n] + f, kind, what) for n, f, kind, what in IN]
    pile = stack(); out += [(pile[2][0], HIT, 'Stack speeds up: 1/16 notes (14 pictures)'), (pile[16][0], HIT, 'Stack speeds up again: 1/32 notes (20 pictures)'), (pile[36][0], HIT, 'Stack stops on today. Counters land on day 92, commit 2717')]
    return sorted(out, key=lambda x: (x[0], x[1] != CUT)), pile
if __name__ == '__main__':
    out, pile = lines()
    print('FUTASAKU TIME-LAPSE: SOUND LIST\n\nBoth videos use the same times. Length 50.000 s, 60 pictures a second.\nTempo 96 BPM: one beat = 0.625 s, one bar = 2.5 s, first beat at 0.000.\nCUT = the picture changes. HIT = put a strong sound here. No label = a small sound.\n')
    print('  TIME   PICTURE  BEAT\n  (sec)   number   no.')
    bar = None
    for f, kind, what in out:
        if int(f / 150 + .01) != bar: bar = int(f / 150 + .01); print(f'\n  --- bar {bar + 1} ---')
        b = f / 37.5; near = round(b * 4) / 4; print(f'{f / 60:7.3f}   {f:5d}  {near + 1 if abs(b - near) < .03 else b + 1:6.2f}   {kind} {what}')
    print('\n\nEVERY CUT IN THE RAPID STACK (37 versions)\n'); [print(f'{f / 60:7.3f}   {f:5d}   day {d:2d}, commit {c}') for f, d, c in [(f, *__import__("timeline").COUNTS[n]) for f, n in pile]]
    print('\nThe online shot (31.250 to 33.133) is a real two-player match, filmed once for each video,\nso its small tile sounds differ. Use one soft sound per cut there.')
