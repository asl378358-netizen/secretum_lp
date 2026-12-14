"""Contract for the future project handler. No endpoint, storage or outbound I/O."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VERSION = '2026-12-14.1'
CATALOG = json.loads((ROOT / 'public/studio/wood/catalog.json').read_text(encoding='utf-8'))
NAMES = {(row['code'], row['st']): row['name'] for row in CATALOG}
METAL = {'aluminium': 'Алюминий', 'black': 'Чёрный', 'champagne': 'Шампань'}
OPEN = {'toward': 'На себя', 'away': 'От себя'}
ROOMS = ('Минимализм', 'Лофт', 'Хай-тек', 'Джапанди')
WALLS = ('Молочно-белый', 'Светлый бежевый', 'Песочный', 'Серо-бежевый',
         'Жемчужно-серый', 'Тёплый серый', 'Графит', 'Светлая венецианская штукатурка',
         'Дымчатая венецианская штукатурка', 'Микроцемент', 'Крупный кирпич', 'Мелкий кирпич')
TYPES = dict(version=str, code=str, structure=str, widthMm=int, heightMm=int,
             finish=str, opening=str, wall=int, room=int)
MATCH_TYPES = dict(TYPES, wall=type(None), wallMode=str, wallCode=str, wallStructure=str, interior=str)


def validate_egger(payload):
    """Call on the egger field after parsing JSON. Reject coercion and client labels."""
    if type(payload) is not dict:
        raise ValueError('fields')
    if payload.get('version') != VERSION:
        raise ValueError('version')
    match = payload.get('room') == 3
    types = MATCH_TYPES if match else TYPES
    if payload.keys() != types.keys():
        raise ValueError('fields')
    for key, typ in types.items():
        if type(payload[key]) is not typ:
            raise ValueError(key)
    pair = payload['code'], payload['structure']
    if pair not in NAMES:
        raise ValueError('decor')
    for key, choices in {
        'widthMm': (600, 700, 800, 900, 1000), 'heightMm': (2200, 2400, 2700, 2900, 3200),
        'finish': METAL, 'opening': OPEN, 'room': range(len(ROOMS)), 'wall': (None,) if match else range(len(WALLS))
    }.items():
        if payload[key] not in choices:
            raise ValueError(key)
    if match:
        if payload['wallMode'] != 'match-door' or payload['interior'] != 'japandi':
            raise ValueError('wallMode')
        if (payload['wallCode'], payload['wallStructure']) != pair:
            raise ValueError('wallDecor')
        wall_name = f"Панели EGGER {pair[0]} {pair[1]} в декоре двери"
    else:
        wall_name = WALLS[payload['wall']]
    metal = METAL[payload['finish']]
    return dict(payload, name=NAMES[pair], edgeAndHardware=metal, direction=OPEN[payload['opening']],
                interior=payload.get('interior', ROOMS[payload['room']]),
                interiorName=ROOMS[payload['room']], wallName=wall_name)


if __name__ == '__main__':
    example = dict(version=VERSION, code='H1181', structure='ST37', widthMm=800,
                   heightMm=2700, finish='champagne', opening='away', room=0, wall=3)
    matched = dict(example, room=3, wall=None, wallCode=example['code'], wallStructure=example['structure'],
                   wallMode='match-door', interior='japandi')
    valid = 0
    for code, st in NAMES:
        for finish, name in METAL.items():
            for opening in OPEN:
                for room in range(3):
                    for wall in range(len(WALLS)):
                        payload = dict(example, code=code, structure=st, finish=finish, opening=opening, room=room, wall=wall)
                        result = validate_egger(payload)
                        assert result['edgeAndHardware'] == name and result['wallName'] == WALLS[wall]
                        valid += 1
                payload = dict(matched, code=code, structure=st, finish=finish, opening=opening,
                               wallCode=code, wallStructure=st)
                result = validate_egger(payload)
                assert result['edgeAndHardware'] == name and result['interiorName'] == 'Джапанди'
                assert code + ' ' + st in result['wallName']
                valid += 1
    bad = [None, {}, dict(example, lock='black'), dict(example, name='test')]
    bad.extend(dict(example, **{k: v}) for k, v in [
        ('room', True), ('room', 4), ('wall', -1), ('wall', 12), ('structure', 'ST10'),
        ('code', 'H99999'), ('heightMm', 2000), ('finish', 'silver'), ('opening', 'left'),
        ('widthMm', 799), ('heightMm', '2700'), ('version', 'old')])
    bad.extend([dict(example, room=3), dict(example, wall=None), dict(example, wallMode='match-door'),
                dict(example, version='2026-12-12.1', room=3), dict(matched, wall=3),
                dict(matched, wallCode='H1180'), dict(matched, wallStructure='ST40'),
                dict(matched, room=2), dict(matched, room=3.0), dict(matched, interior='classic'),
                dict(matched, wallMode='manual'), dict(matched, lock='black')])
    bad.extend({k: v for k, v in matched.items() if k != missing} for missing in MATCH_TYPES)
    for case in bad:
        try:
            validate_egger(case)
        except ValueError:
            continue
        raise AssertionError(case)
    print(f'OK: {valid} valid combinations, {len(bad)} invalid inputs')
