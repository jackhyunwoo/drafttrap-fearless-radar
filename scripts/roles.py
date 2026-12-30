"""Champion -> role affinity weights used to slot picks into a role board.

Roles: T (top), J (jungle), M (mid), B (bot), S (support).
Primary role = 1.0, secondary = 0.55, tertiary = 0.25. These are hand-curated from
pro-play role conventions; `build_pack.py` validates them against the roster data
(each game is assigned the maximum-likelihood permutation of champions to roles).
"""

PRIMARY = {
    # Top
    "Rumble": "T", "Ambessa": "T", "K'Sante": "T", "Sion": "T", "Renekton": "T", "Gwen": "T",
    "Jayce": "T", "Camille": "T", "Jax": "T", "Aatrox": "T", "Ornn": "T", "Gnar": "T", "Yorick": "T",
    "Dr. Mundo": "T", "Cho'Gath": "T", "Olaf": "T", "Kennen": "T", "Kled": "T", "Malphite": "T",
    "Gangplank": "T", "Irelia": "T", "Garen": "T", "Sett": "T", "Urgot": "T", "Fiora": "T",
    "Mordekaiser": "T", "Nasus": "T", "Riven": "T", "Tryndamere": "T", "Quinn": "T", "Darius": "T",
    "Singed": "T", "Shen": "T", "Volibear": "T", "Smolder": "B", "Vayne": "B", "Warwick": "J",
    # Jungle
    "Xin Zhao": "J", "Vi": "J", "Wukong": "J", "Sejuani": "J", "Skarner": "J", "Nocturne": "J",
    "Viego": "J", "Jarvan IV": "J", "Trundle": "J", "Lillia": "J", "Nidalee": "J", "Lee Sin": "J",
    "Elise": "J", "Ivern": "J", "Rek'Sai": "J", "Kindred": "J", "Kha'Zix": "J", "Amumu": "J",
    "Fiddlesticks": "J", "Shyvana": "J", "Diana": "J", "Karthus": "J", "Hecarim": "J", "Rammus": "J",
    "Zac": "J", "Udyr": "J", "Ekko": "J", "Naafiri": "M", "Nautilus": "S",
    # Mid
    "Azir": "M", "Ahri": "M", "Viktor": "M", "Orianna": "M", "Aurora": "M", "Yone": "M",
    "Galio": "M", "Akali": "M", "Cassiopeia": "M", "Anivia": "M", "Hwei": "M", "Syndra": "M",
    "Twisted Fate": "M", "LeBlanc": "M", "Mel": "M", "Qiyana": "M", "Yasuo": "M", "Zed": "M",
    "Zoe": "M", "Aurelion Sol": "M", "Swain": "M", "Lissandra": "M", "Vex": "M", "Veigar": "M",
    "Kassadin": "M", "Malzahar": "M", "Sylas": "M", "Taliyah": "J", "Ryze": "M", "Corki": "M",
    "Tristana": "M", "Vladimir": "M", "Talon": "M",
    # Bot
    "Kai'Sa": "B", "Varus": "B", "Ezreal": "B", "Jhin": "B", "Miss Fortune": "B", "Ashe": "B",
    "Xayah": "B", "Yunara": "B", "Sivir": "B", "Kalista": "B", "Caitlyn": "B", "Zeri": "B",
    "Ziggs": "B", "Aphelios": "B", "Jinx": "B", "Lucian": "B", "Senna": "S", "Kog'Maw": "B",
    "Nilah": "B", "Twitch": "B", "Draven": "B",
    # Support
    "Alistar": "S", "Rell": "S", "Rakan": "S", "Leona": "S", "Braum": "S", "Bard": "S",
    "Lulu": "S", "Nami": "S", "Renata Glasc": "S", "Milio": "S", "Zyra": "S", "Blitzcrank": "S",
    "Thresh": "S", "Pyke": "S", "Tahm Kench": "S", "Taric": "S", "Morgana": "S", "Yuumi": "S",
    "Soraka": "S", "Janna": "S", "Sona": "S", "Karma": "S", "Neeko": "M", "Seraphine": "S",
    "Zilean": "S", "Lux": "S", "Xerath": "M",
    # flex picks / newer champions (data-verified)
    "Annie": "M", "Brand": "J", "Gragas": "J", "Graves": "J", "Locke": "M",
    "Maokai": "J", "Pantheon": "J", "Poppy": "S", "Zaahen": "J",
}

SECONDARY = {
    "Rumble": ["M"], "Pantheon": ["J", "T"], "Skarner": ["T"],
    "Poppy": ["J", "T"], "Sylas": ["T"], "Yone": ["T"], "Akali": ["T"], "Jayce": ["M"],
    "Aurora": ["T"], "Cassiopeia": ["T"], "Ryze": ["T"], "Vladimir": ["T"], "Irelia": ["M"],
    "Yasuo": ["T", "B"], "Taliyah": ["M"], "Corki": ["B"], "Tristana": ["B"], "Lucian": ["M"],
    "Ashe": ["S"], "Senna": ["B"], "Seraphine": ["B"], "Karma": ["M"], "Neeko": ["S"],
    "Galio": ["S"], "Tahm Kench": ["T"], "Malphite": ["S"], "Sett": ["S"],
    "Volibear": ["T"], "Jax": ["J"], "Camille": ["J"], "Gragas": ["J", "T", "M"],
    "Maokai": ["J", "T"], "Trundle": ["T"], "Olaf": ["J"], "Smolder": ["B"], "Vayne": ["T"],
    "Morgana": ["M"], "Ziggs": ["M"], "Hwei": ["B"], "Swain": ["S"], "Annie": ["S"],
    "Kennen": ["M"], "Vex": ["S"], "Xerath": ["S"], "Lux": ["M"], "Zilean": ["M"],
    "Diana": ["M"], "Ekko": ["M"], "Talon": ["J"], "Qiyana": ["J"], "Naafiri": ["J"],
    "Zed": ["J"], "Ivern": ["S"], "Amumu": ["S"], "Zac": ["T"], "Udyr": ["T"],
    "Warwick": ["T"], "Twitch": ["J"], "Brand": ["S"], "Zyra": ["M"], "Wukong": ["T"],
    "Lee Sin": ["T"], "Viego": ["T"], "Vi": ["T"], "Nocturne": ["T"], "Jarvan IV": ["T"],
    "Xin Zhao": ["T"], "Sejuani": ["T"], "Sion": ["S"], "Ornn": ["S"], "Cho'Gath": ["S"],
}

ROLES = ["T", "J", "M", "B", "S"]


def role_weights(champion: str) -> dict[str, float]:
    """Return {role: weight} for a champion. Unknown champions default to a flat prior."""
    w: dict[str, float] = {}
    p = PRIMARY.get(champion)
    if p:
        w[p] = 1.0
    for r in SECONDARY.get(champion, []):
        if w.get(r, 0) < 0.55:
            w[r] = 0.55
    if not w:
        w = {r: 0.2 for r in ROLES}
    return w
