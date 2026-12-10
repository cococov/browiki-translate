# Match the original label as well as the exact source revision and URL.
# Several arena opponents share a copied URL despite being different monsters.
REVIEWED_DATABASE_LINKS = {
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
