# Match the original label as well as the exact source revision and URL.
# Several arena opponents share a copied URL despite being different monsters.
REVIEWED_DATABASE_LINKS = {
    (87, 52102): {
        ("Elmo de Orc Herói", "item/5095"): "item/5094",
    },
    (72, 49018): {
        ("carta Golem", "item/4073"): "item/4072",
    },
    (109, 40072): {
        ("Pedra de Crítico 3", "item/4818"): "item/4816",
        ("DEFM +4", "item/4751"): "item/4787",
    },
    (9137, 50011): {
        ("Entweihen Crothen", "monster/501"): "monster/1957",
        ("Bafomé", "monster/602"): "monster/1929",
        ("Bakonawa", "monster/501"): "monster/2320",
        ("Buwaya", "monster/717"): "monster/2319",
        ("Amdarais", "monster/523"): "monster/2476",
        ("Rainha Verme", "monster/501"): "monster/2529",
        ("Fenrir", "monster/501"): "monster/2564",
        ("Celine Kimi", "monster/506"): "monster/2996",
        ("Necromante de Morroc", "monster/503"): "monster/3000",
        ("Ceifador Ankou", "monster/501"): "monster/3029",
        ("Deus Morroc", "monster/503"): "monster/3097",
        ("Amdarais Sombrio", "monster/501"): "monster/3150",
        ("Grand Pere", "monster/502"): "monster/3073",
        ("Charleston 03", "monster/503"): "monster/3124",
        ("Sara", "monster/503"): "monster/3190",
        ("Capitão Ferlock", "monster/2301"): "monster/3181",
        ("T_W_O", "monster/601"): "monster/3254",
        ("Bijou", "monster/517"): "monster/3450",
        ("Jack Wolf", "monster/516"): "monster/3473",
        ("Sombra de Nidhogg", "monster/611"): "monster/2022",
        ("Dragão Púrpura", "monster/528"): "monster/2131",
        ("Bangungot", "monster/645"): "monster/2317",
        ("Lorde Irine", "monster/601"): "monster/2542",
        ("Angústia Torturante", "monster/601"): "monster/2959",
    },
    (8168, 51601): {
        ("Combinador de Sombrios", "item/23153"): "item/22529",
        ("Combinador de Atena", "item/101181"): "item/23666",
        ("Combinador Tempestivo", "item/100572"): "item/100596",
    },
    (108, 52283): {
        ("AGI +1", "item/4700"): "item/4730",
        ("VIT +1", "item/4730"): "item/4740",
        ("SAB +3", "item/312192"): "item/312191",
        ("T.CRÍT", "item/4818"): "item/311088",
        ("C.Mais", "item/4863"): "item/311090",
    },
    (11032, 50747): {("Orbe Lupino - SPR 4", "item/310641"): "item/310642"},
    (110, 51783): {
        ("INT +5", "item/4713"): "item/4714",
        ("SP +50", "item/4801"): "item/4800",
        ("SP +100", "item/4802"): "item/4801",
        ("DES +5", "item/4713"): "item/4724",
        ("+6", "item/4761"): "item/4792",
        ("+500", "item/4796"): "item/4799",
        ("+100", "item/4802"): "item/4801",
        ("+8", "item/4787"): "item/4789",
        ("+12", "item/4806"): "item/4794",
        ("INT +2", "item/4713"): "item/4711",
        ("+3", "item/4713"): "item/4712",
        ("+2", "item/4723"): "item/4721",
        ("+3", "item/4723"): "item/4722",
        ("INT +2", "item/4710"): "item/4711",
        ("DES +2", "item/4713"): "item/4721",
        ("ATQ +1%", "item/4766"): "item/4819",
        ("+2", "item/4742"): "item/4741",
        ("ATQ +2%", "item/4767"): "item/4766",
        ("+2%", "item/4869"): "item/4862",
    },
    (10939, 50140): {("Arco Primordial", "item/700018"): "item/700013"},
    (88, 50739): {
        ("Fumacento Feroz", "monster/2650"): "monster/2654",
        ("Koko Brutal", "monster/1634"): "monster/2869",
        ("Goblin Fugaz", "monster/1634"): "monster/2813",
        ("Despertador", "monster/2477"): "monster/2917",
        ("Rafflesia Ágil", "monster/2906"): "monster/2695",
    },
    (102, 52067): {("Carta Gabiru", "item/27290"): "item/27176"},
    (91, 27755): {
        ("Sorrateiros", "monster/1248"): "monster/1037",
        ("Sorrateiro", "monster/1248"): "monster/1037",
        ("Soldadinhos de Chumbo", "monster/1037"): "monster/1248",
        ("Argiopes", "monster/1068"): "monster/1099",
        ("Ridewords", "monster/1068"): "monster/1195",
        ("Rideword", "monster/1068"): "monster/1195",
        ("Ermitão Maligno", "monster/1402"): "monster/1412",
        ("Lontras", "monster/1317"): "monster/1323",
    },
    (2304, 41081): {("General Daehyeon", "monster/2255"): "monster/2253"},  # Quest 7536
    (8944, 51670): {("S-SPR", "item/29530"): "item/29532"},
    (7640, 39852): {("Asa de Mosca de Iniciante", "item/601"): "item/12323"},
}


def database_label(key, text, target, previous):
    # Mora abbreviates both INT and DEX as "+2" after their respective +1 links.
    if key == (110, 51783) and target == "item/4713" and text == "+2":
        if previous in ("INT +1", "DES +1"):
            return previous[:-1] + "2"
    return text


def item_icon(target):
    if target.startswith("item/"):
        return f"https://static.divine-pride.net/images/items/{target}.png"
    return None


def reviewed_icon_change(key, before, after):
    return bool(before and after) and any(item_icon(src) == before and item_icon(dst) == after
               for (_, src), dst in REVIEWED_DATABASE_LINKS.get(key, {}).items())
