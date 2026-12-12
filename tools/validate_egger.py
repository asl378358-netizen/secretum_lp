"""Contract for the future project handler. No endpoint, storage or outbound I/O."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VERSION = '2026-12-12.1'
CATALOG = json.loads((ROOT / 'public/studio/wood/catalog.json').read_text(encoding='utf-8'))
NAMES = {(row['code'], row['st']): row['name'] for row in CATALOG}
METAL = {'aluminium': 'Алюминий', 'black': 'Чёрный', 'champagne': 'Шампань'}
OPEN = {'toward': 'На себя', 'away': 'От себя'}
ROOMS = ('Минимализм', 'Лофт', 'Хай-тек', 'Классика')
WALLS = ('Молочно-белый', 'Светлый бежевый', 'Песочный', 'Серо-бежевый',
         'Жемчужно-серый', 'Тёплый серый', 'Графит', 'Светлая венецианская штукатурка',
         'Дымчатая венецианская штукатурка', 'Микроцемент', 'Крупный кирпич', 'Мелкий кирпич')
TYPES = dict(version=str, code=str, structure=str, widthMm=int, heightMm=int,
             finish=str, opening=str, wall=int, room=int)


def validate_egger(payload):
    """Call on the egger field after parsing JSON. Reject coercion and client labels."""
    if type(payload) is not dict or payload.keys() != TYPES.keys():
        raise ValueError('fields')
    for key, typ in TYPES.items():
        if type(payload[key]) is not typ:
            raise ValueError(key)
    if payload['version'] != VERSION:
        raise ValueError('version')
    pair = payload['code'], payload['structure']
    if pair not in NAMES:
        raise ValueError('decor')
    for key, choices in {
        'widthMm': (600, 700, 800, 900, 1000), 'heightMm': (2200, 2400, 2700, 2900, 3200),
        'finish': METAL, 'opening': OPEN, 'room': range(len(ROOMS)), 'wall': range(len(WALLS))
    }.items():
        if payload[key] not in choices:
            raise ValueError(key)
    metal = METAL[payload['finish']]
    return dict(payload, name=NAMES[pair], edgeAndHardware=metal, direction=OPEN[payload['opening']],
                interior=ROOMS[payload['room']], wallName=WALLS[payload['wall']])


if __name__ == '__main__':
    example = dict(version=VERSION, code='H1181', structure='ST37', widthMm=800,
                   heightMm=2700, finish='champagne', opening='away', room=0, wall=3)
    for code, st in NAMES:
        for finish in METAL:
            assert validate_egger(dict(example, code=code, structure=st, finish=finish))['edgeAndHardware']==METAL[finish]
    bad = [None, {}, dict(example, lock='black'), dict(example, name='test')]
    bad.extend(dict(example, **{k: v}) for k, v in [
        ('room', True), ('room', 4), ('wall', -1), ('wall', 12), ('structure', 'ST10'),
        ('code', 'H99999'), ('heightMm', 2000), ('finish', 'silver'), ('opening', 'left'),
        ('widthMm', 799), ('heightMm', '2700'), ('version', 'old')])
    for case in bad:
        try:
            validate_egger(case)
        except ValueError:
            continue
        raise AssertionError(case)
    print(f'OK: {len(NAMES)*len(METAL)} valid combinations, {len(bad)} invalid inputs')
