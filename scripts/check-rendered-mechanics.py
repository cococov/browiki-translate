"""Check critical mechanics in the original revision, imported HTML and production build."""
import argparse
import json
import re
import subprocess
from collections import Counter
from pathlib import Path

from lxml import html

from item_label import item_id, preceding_count
from translate_articles import reviewed_coordinate

ROOT = Path(__file__).resolve().parents[1]
# Each expression belongs to one row or paragraph in the cited revision.
CASES = (
    (7224, 45518, "tr", r"Mostre ao Capitão quem manda.*Noviços",
     r"Show the Weak Captain Who.s Boss", r"Demuestra al Capitán Débil Quién Manda"),
    (7224, 45518, "tr", r"Mostre ao Capitão quem manda.*Ferlock 1 vez",
     r"Show the Captain Who.s Boss", r"Demuestra al Capitán Quién Manda"),
    (87, 52102, "tr", r"Herói dos Orcs.*55.*Elmo de Orc Herói",
     r"55.*Helmet of Orc Hero", r"55.*Casco de Héroe orco"),
    (11875, 52188, "tr", r"Ofensiva Fatal.*150 Poeira Venenosa",
     r"Shadow Chaser.*Fatal Menace.*150 Poisonous Powder", r"Perseguidor de Sombras.*Amenaza Mortal.*150 Polvo Venenoso"),
    (11875, 52188, "tr", r"Escudo Compressor.*25 Pedaço de Ferro Sólido",
     r"Shield Press.*25 Solid Iron Pieces", r"Presión de Escudo.*25 Piezas de hierro macizo"),
    (11875, 52188, "li", r"Vil Invernal não há cobrança", r"Dim Glacier weapons, you don’t need",
     r"Vil Invernal no necesitas"),
    (96, 49848, "tr", r"Mardol.*teg_dun02", r"Mardol.*arug_dun01", r"Mardol.*arug_dun01"),
    (9137, 50011, "tr", r"Memórias de Sara.*Lorde Irine", r"Irene The Wise Elder.*100", r"Irene la Anciana Sabia.*100"),
    (69, 48364, "tr", r"Trocar de AI.*/merai", r"Switch AI.*/merai", r"Cambiar de IA.*/merai"),
    (69, 48364, "li", r"USER_AI.*apenas 1 AI", r"only one custom AI in USER_AI", r"una sola IA personalizada en USER_AI"),
    (88, 50739, "li", r"dobro de EXP.*primeira vez", r"double EXP the first time", r"doble de EXP la primera vez"),
    (82, 52082, "li", r"RODEX remove a lealdade", r"RODEX resets your pet’s intimacy", r"RODEX elimina la intimidad"),
    (82, 52082, "li", r"apenas 1 ponto de lealdade.*20 pontos",
     r"only 1 intimacy point.*unevolved pet loses 20", r"solo pierde 1 punto de intimidad.*sin evolucionar pierde 20"),
    (74, 49991, "li", r"Drena 10% do HP máx.*até 9 de HP",
     r"Drains 10% of your maximum HP every second until you have 9 HP",
     r"Pierdes un 10% de tu HP máximo por segundo hasta quedarte con 9 de HP"),
    (74, 49991, "li", r"Não remove a inversão da tela",
     r"won’t restore the screen orientation", r"no devuelve la pantalla a su posición normal"),
    (2161, 44639, "li", r"Esquerda - Direita - Cima - centro",
     r"Left Right Up Center", r"Izquierda, derecha, arriba, centro"),
    (2161, 44639, "li", r"não deve clicar nela",
     r"don’t click her", r"no hagas clic en ella"),
    (2161, 44639, "li", r"Não equipe este anel até o final da missão",
     r"Don’t equip the ring until you finish the quest", r"No te equipes el anillo hasta terminar la misión"),
    (2304, 41081, "a", r"General Daehyeon", r"General Daehy", r"General Daehy"),
    (66, 50300, "code", r"Conjuração = A .*DES × 2 .*530.*1 − E ÷ 100",
     r"Cast time = A .*DEX × 2 .*530.*1 − E ÷ 100",
     r"Tiempo de lanzamiento = A .*DES × 2 .*530.*1 − E ÷ 100"),
    (66, 50300, "p", r"Todo nível de base atingido.*6 atributos",
     r"Each Base Level gives you points.*six stats", r"Cada nivel base te da puntos.*seis atributos"),
    (66, 50300, "li", r"125 de força.*[/]str[+] 124",
     r"125 STR.*[/]str[+] 124", r"125 de FUE.*[/]str[+] 124"),
    (2254, 47344, "tr", r"5 Chapim", r"5 Parus", r"5 Parus"),
    (11838, 51768, "tr", r"Broche de Pinguicula", r"Waterdrop Brooch", r"Broche Gota de Agua"),
    (12012, 52186, "li", r"Este livro não é uma instância",
     r"This book is not an instance", r"Este libro no es una instancia"),
    (12013, 52156, "li", r"Este livro não é uma instância",
     r"This book is not an instance", r"Este libro no es una instancia"),
    (12014, 52157, "li", r"Este livro é uma instância",
     r"This book takes place in an instance", r"Este libro se desarrolla en una instancia"),
    (12015, 52158, "li", r"Este livro é uma instância",
     r"This book takes place in an instance", r"Este libro se desarrolla en una instancia"),
    (8503, 52098, "li", r"nível 2 ao custo de 1\.000 Fragmento de Sonho",
     r"level 2 for 1,000 × Dream Fragment", r"nivel 2 a cambio de 1\.000 × Fragmento de Sueño"),
    (10969, 47825, "block", r"Dois jogadores.*até 3 segundos",
     r"Two players must talk to the same NPC within 3 seconds", r"Dos jugadores.*diferencia máxima de 3 segundos"),
    (2351, 44630, "li", r"FRIO digite 30",
     r"COLD \(EN\) → 20, FRÍO \(ES\) → 32, FRIO \(PT-BR\) → 30",
     r"COLD \(EN\) → 20, FRÍO \(ES\) → 32, FRIO \(PT-BR\) → 30"),
    (10104, 47762, "li", r"não poderá fazer o modo Normal e o Difícil no mesmo dia",
     r"cannot complete both Normal and Hard modes on the same day", r"No puedes hacer el modo normal y el difícil el mismo día"),
    (2126, 44229, "li", r"65 de Economia e 30 de Defesa",
     r"more than 65 Economy and more than 30 Defense", r"más de 65 de Economía y más de 30 de Defensa"),
    (153, 42587, "li", r"30% de chance de falha e custa 30",
     r"30% chance of failure and costs 30", r"30 % de probabilidad de fallar y cuesta 30"),
    (2129, 27801, "tr", r"\+4 arma de nível 4", r"\+4 level 4 weapon", r"arma de nivel 4 \+4"),
    (9970, 40939, "li", r"Celine Falsificada com 10%.*diferença de 30%",
     r"Fake Celine appears with 10% HP.*30% difference", r"Celine falsa aparece con un 10 % de HP.*diferencia del 30 %"),
    (9012, 41315, "li", r"3\.500\.000 de EXP de base, 2\.500\.000 de classe e 5",
     r"3,500,000 Base EXP, 2,500,000 Job EXP and 5", r"3\.500\.000 de EXP base, 2\.500\.000 de EXP de clase y 5"),
    (9012, 41315, "tr", r"\+9 Bastão do Sobrevivente .*125 Pedra Ilusional",
     r"\+9 Survivor's Rod \(Dex\).*125", r"\+9 Báculo del Sobreviviente \(DES\).*125"),
    (9012, 41315, "tr", r"\+9 Bastão do Sobrevivente .*15 Boneca de Argila",
     r"\+9 Survivor's Rod \(INT\).*15", r"\+9 Báculo del Sobreviviente \(INT\).*15"),
    (9155, 51409, "block", r"Do nível 6 em diante, não consome",
     r"level 6 and above.*no longer consumes a Spirit Sphere", r"nivel 6.*deja de consumir una esfera espiritual"),
    (9156, 52244, "block", r"Se usada com adagas, o dano é dobrado",
     r"Using a dagger doubles the damage", r"Si usas una daga, el daño se duplica"),
    (9986, 47342, "li", r"^160 Batata$", r"^160 ?Potatoes?$", r"^160 ?Papas?$"),
    (9986, 47342, "li", r"^50 ?Carne$", r"^50 ?Meat$", r"^50 ?Carne$"),
    (6836, 52258, "block", r"Consome 10 projéteis.*11 projéteis",
     r"at least 11 bullets.*consumes 10", r"al menos 11 balas.*consume 10"),
    (10312, 49644, "block", r"Não pode estar abaixo de 40%.*Não pode estar abaixo de 30%",
     r"at least 40% full.*at least 30% full", r"al menos al 40 ?%.*al menos al 30 ?%"),
    (11116, 49774, "li", r"Todos eram aprendizes", r"Everyone was a Novice", r"Todos eran Novices"),
    (9242, 51969, "td", r"Docinho Dasik", r"Dasik Sweets", r"Dulces Dasik"),
    (6752, 40378, "p", r"não possuem clã", r"without a guild meet", r"no tienen clan convencional conocer"),
    *((page, revision, "block", r"A zona tem 3x3 células", r"LATAM tooltip specifies 1 cell",
       r"cliente LATAM indica 1 celda")
      for page, revision in [(10530, 51562), (10531, 51576), (10532, 51563), (10533, 51575)]),
    (8594, 52248, "block", r"O alvo marcado recebe o dano duas vezes",
     r"The marked target takes damage twice", r"El objetivo marcado recibe daño dos veces"),
    (2253, 41360, "li", r"Aguarde 23 horas", r"Wait about 24 hours", r"Espera unas 24 horas"),
    (2253, 41360, "li", r"Continuar incomodando", r"Bully anyway.*30 wins", r"Continúa atormentando.*30 veces"),
    (9148, 41634, "li", r"Elimine 10 Nove-Caudas", r"Defeat 10 Nine Tail", r"Derrota a 10 Nueve Colas"),
    (6534, 39902, "li", r"NÃO utilize este item", r"Do not use this item yet", r"Todavía no uses este objeto"),
    (2152, 27827, "td", r"O maior criador de venenos", r"Song Zhi Du.*in bed.*frost", r"Song Zhi Du.*En la cama.*Escarcha"),
    (2295, 31013, "li", r"Digite 31425", r"Enter 31425", r"Escribe 31425"),
    (116, 49188, "link:treasure02", r"Navio Fantasma - 1º andar",
     r"Alberta Sunken Ship Floor 2", r"Barco hundido de Alberta, piso 2"),
    (117, 51933, "block", r"10 Pedaço de Chumbo\s*\+ 50\.000 zeny",
     r"10 Clock Lead\s*\+ 50,000 zeny", r"10 Trozo de Plomo\s*\+ 50\.000 zenys"),
    (128, 50041, "block", r"70% de chance de sucesso e não perde o equipamento",
     r"70% chance of success\. A failed reset keeps the equipment intact",
     r"70\s*% de probabilidad de éxito\. Si el reinicio falla, conservas el equipo"),
    (130, 42662, "block", r"Há chances de falha ao encantar e você perderá seu equipamento",
     r"If enchanting fails, the equipment is destroyed", r"Si el encantamiento falla, pierdes el equipo"),
    (10970, 50773, "link:1000405", r"8 Fragmentos de Ametistas", r"8 Amethyst Fragments", r"8 Fragmentos de Amatista"),
    (6987, 51770, "link:6909", r"^2 MiauMiau$", r"^2 Nyangvine$", r"^2 Miaufrutos$"),
    (6987, 51770, "link:6909", r"^3 MiauMiau$", r"^3 Nyangvine$", r"^3 Miaufrutos$"),
    (180, 47137, "td", r"5\s*% por segundo", r"5\s*% per second", r"5\s*% por segundo"),
    (2341, 47253, "li", r"arma.{0,60}não poderá ultrapassar 400", r"weapon must weigh 400 or less", r"arma debe pesar 400 o menos"),
    (98, 37447, "block", r"Não funciona dentro de instâncias", r"cannot transfer leadership inside instances", r"no puedes transferir el liderazgo dentro de las instancias"),
    (7545, 51782, "block", r"metade do HP, o dano é aumentado em 100%", r"below 50% HP, Picky Peck deals double damage", r"menos del 50% de sus HP, Picoteo de Pollito inflige el doble"),
    (7529, 50483, "block", r"HP máximo do personagem", r"maximum HP of the target", r"HP máximos del objetivo"),
    (7530, 50484, "block", r"HP máximo do usuário que conjurou", r"maximum HP of the caster", r"HP máximos de quien lanza"),
    (6358, 47509, "link:2564", r"Fenr", r"^Fenrir$", r"^Fenrir$"),
    (7233, 41637, "block", r"Fale com os 7 prisioneiros",
     r"Speak to the eight prisoners in sectors A–H", r"Habla con los ocho presos de los sectores A a H"),
    (8593, 50599, "block", r"menos que 10 de HP, a habilidade falha",
     r"fewer than 10 HP, the skill fails", r"menos de 10 HP, la habilidad falla"),
    (9159, 50640, "td", r"^7x7 células$", r"^3×3 cells$", r"^3×3 celdas$"),
    (8563, 47225, "td", r"\(Nv\. da hab\. × 30\) - 180",
     r"180 seconds − \(skill level × 30 seconds\)", r"180 segundos − \(nivel de habilidad × 30 segundos\)"),
    (10377, 49173, "block", r"destrua a Energia da Água",
     r"destroy the Water Essence", r"destruye el Elemento del agua"),
    (10380, 49631, "block", r"Bafomé Primordial até três vezes",
     r"Baphomet three times in total", r"Bafomé Primordial tres veces en total"),
    (10546, 52341, "td", r"^1 flecha$", r"^1 arrow$", r"^1 flecha$"),
    (6846, 50539, "td", r"30 \+ \(Nv\. da habilidade × 12\) segundos",
     r"15 × \(skill level \+ 1\) seconds", r"15 × \(nivel de habilidad \+ 1\) segundos"),
    (8935, 43644, "block", r"200\.000 de EXP de base e 180\.000 de EXP de classe parcelado em 6 vezes",
     r"200,000 Base EXP and 180,000 Job EXP per payout, across 6 payouts",
     r"200\.000 de EXP base y 180\.000 de EXP de clase en cada una de las 6 entregas"),
    (10542, 46175, "td", r"^Chicote ou Instrumento musical$",
     r"^Bow, whip, or musical instrument$", r"^Arco, látigo o instrumento musical$"),
    (11118, 49766, "block", r"Selecione Abrir Porta para criar a fila",
     r"one-person party to enter the instance", r"grupo de una persona para entrar en la instancia"),
    (10101, 43690, "link:20637", r"^Almoxarife$", r"^Beta Itemkeeper$", r"^Almacenista$"),
    (10544, 51510, "td", r"^1 flecha$", r"^1 arrow$", r"^1 flecha$"),
    (10012, 42696, "block", r"A cada 3 segundos, o MVP regenera 0,5% de HP",
     r"Every 3 seconds, the MVP recovers 0\.5% of its HP",
     r"Cada 3 segundos, el MVP recupera el 0,5\s*% de sus HP"),
    (6847, 51431, "td", r"^1 Projétil$", r"^1 bullet$", r"^1 bala$"),
    (6847, 51431, "td", r"^Espingarda$", r"^Shotgun$", r"^Escopeta$"),
    (8583, 52247, "block", r"após usar Chute Solar",
     r"during the combo window immediately after Blaze Kick",
     r"durante la ventana de combo inmediatamente después de Patada Abrasadora"),
    (9805, 46543, "block", r"Não pode ser conjurada fora dos mapas de PvP e castelos",
     r"only cast it on PvP maps and in castles", r"Solo puedes lanzarlo en mapas de PvP y en castillos"),
    (10013, 42698, "block", r"possui 33 vezes mais DEF que sua versão normal",
     r"has 33 times the DEF of its normal version", r"tiene 33 veces la DEF de su versión normal"),
    (11117, 49750, "li", r"Aceite o desafio e prepare-se para uma instância",
     r"Form a one-person party and accept the challenge", r"Forma un grupo de una sola persona y acepta el reto"),
    (11117, 49750, "li", r"destruir a instância e solicitá-la novamente",
     r"destroy the old instance and reserve a new one", r"destruye la instancia anterior y reserva una nueva"),
    (8580, 52250, "tr", r"^1\s+700%\s+20$", r"^1\s+800%\s+20$", r"^1\s+800%\s+20$"),
    (8580, 52250, "block", r"Drena 1 de SP por segundo",
     r"drains 1 SP per second", r"consume 1 SP por segundo"),
    (8590, 52252, "tr", r"^7\s+2\.225%\s+76$", r"^7\s+2,250%\s+76$", r"^7\s+2\.250%\s+76$"),
    (8371, 43648, "link:3628", r"^Malícia$", r"^Heart Hunter Ebel$", r"^Cazacorazones Ebel$"),
    (8383, 25587, "li", r"Juno com 3 Natureza Grandiosa",
     r"Juno with 4 Great Nature", r"Juno con 4 Gran Naturaleza"),
    (11219, 51633, "td", r"^6 Projéteis$", r"^6 equipped bullets$", r"^6 balas equipadas$"),
    (10538, 48496, "td", r"110 \+ \(Nv\. da habilidade × 10\)",
     r"110 − \(skill level × 10\)", r"110 − \(nivel de habilidad × 10\)"),
    (10543, 51511, "td", r"^1 flecha$", r"^1 equipped arrow$", r"^1 flecha equipada$"),
    (10545, 52340, "td", r"^1 flecha$", r"^1 equipped arrow$", r"^1 flecha equipada$"),
    (10545, 52340, "li", r"Remove o estado de Desarranjo Musical",
     r"The blast removes the Sound Stigma", r"La explosión elimina la Marca Sonora"),
    (11031, 49118, "li", r"^Pó Secreto 6g$", r"^Add 6 g\.$", r"^Poner 6 g\.$"),
    (7232, 37393, "li", r"Manteiga \(losango\): Gosto suave",
     r"Giantaurus Butter \(diamond\) for a soft taste", r"Mantequilla \(rombo\) para un sabor suave"),
    (6835, 52259, "td", r"^5 Projéteis$", r"^3 bullets$", r"^3 balas$"),
    (8581, 52249, "block", r"Cancela o status de Penumbra",
     r"Using the skill ends New Moon mode", r"Al usarla, termina el modo Luna nueva"),
    (6784, 45534, "li", r"atinge armadilhas e oponentes",
     r"hits traps and enemies", r"alcanza a las trampas y a los enemigos"),
    (10308, 50787, "block", r"Autômatos de Batalha Rápida \(ABR\)",
     r"Automatic Battle Robots \(ABRs\)", r"Autómatas de Batalla Rápida \(ABR\)"),
    (10300, 48840, "li", r"^.*Machado na esquerda dá -20$",
     r"axe in the left hand gives a −20 penalty", r"hacha en la mano izquierda aplica una penalización de −20"),
    (11852, 51952, "td", r"Reseta 4 da manhã", r"Resets at 04:00", r"Reinicia a las 04:00"),
    (11852, 51952, "li", r"Um membro do grupo deve acompanhar a Patrulha em 5 checkpoints",
     r"At least one member of the party must follow the patrol through all 5 checkpoints",
     r"Al menos un integrante del grupo debe seguir a la patrulla por los 5 puntos de control"),
    (11852, 51952, "li", r"Informar número de membros",
     r"Report the patrol headcount", r"Informar el número de patrulleros"),
    (9285, 38629, "td", r"^3 horas$", r"^3 hours$", r"^3 horas$"),
    (9285, 38629, "li", r"desaparece assim que o andar for limpo",
     r"disappears once the other monsters are defeated", r"desaparece cuando derrotas a los demás monstruos"),
    (10202, 47162, "li", r"eliminar 5 Lula-explosiva e Galaring",
     r"defeat 5 of each monster type, Squid Bomb and Galaring", r"derrota a 5 monstruos de cada tipo, Calamar Explosivo y Galaring"),
    (10549, 46306, "td", r"^Usuário$", r"^Enemies within range of the caster$",
     r"^Enemigos dentro del alcance del lanzador$"),
    (10281, 49167, "li", r"Na instância, converse com Yoop para iniciar",
     r"If the attackers put out the fire or dry the spring, leave and restart",
     r"Si los monstruos apagan el fuego o secan el manantial, sal y reinicia"),
    (6795, 50293, "td", r"^20%$", r"^20% of max HP$", r"^20% de los HP máximos$"),
    (6532, 27100, "li", r"Desarme 10 Armadilhas",
     r"Disarm 10 traps", r"Desactiva 10 trampas"),
    (10217, 44236, "li", r"Virar na vertical", r"Rotate it vertically", r"Girar verticalmente"),
    (10379, 49614, "li", r"Selecione qualquer opção até uma mandrágora",
     r"I place it in the box", r"La meto en la caja"),
    (93, 27814, "tr", r"Raydric, Raydric Arqueiro,", r"Raydric, Raydric Archer,", r"Raydric, Arquero Raydric,"),
    (6838, 51429, "block", r"Consome todas as suas moedas ativas",
     r"Consumes all of your active Coins", r"Consume todas tus Monedas activas"),
    (9140, 40592, "li", r"As Poções Menores podem ser convertidas",
     r"five potions of the same type and 200,000 zeny", r"cinco pociones del mismo tipo y 200.000 zenys"),
    (11845, 50915, "li", r"1 Moeda Gastronômica de Prata é consumida",
     r"Each tasting consumed 1 Silver Gourmet Coin", r"Cada degustación consumía 1 Moneda Gastronómica de Plata"),
    (6970, 34298, "block", r"Não há um limite diário para enviar cartas",
     r"daily limit of 300 outgoing messages", r"límite diario de 300 envíos"),
    (6970, 34298, "li", r"até 5 itens por carta, eles não podem ultrapassar 4\.000 de peso",
     r"five different items with a combined weight of 4,000 or less",
     r"cinco tipos de objetos con un peso combinado de 4\.000 o menos"),
    (6844, 51430, "td", r"^1 Míssil Cauda de Dragão$",
     r"^1 Dragon Tail Missile$", r"^1 Misil Cola de Dragón$"),
    (10103, 51673, "li", r"não acontecer no seu campo de visão, você não receberá a premiação",
     r"dies outside your field of vision, you get no reward",
     r"muere fuera de tu campo de visión, no recibes la recompensa"),
    (8372, 40811, "li", r"a primeira opção é sempre de cor vermelha e a segunda é azul",
     r"The first option is always red\. The second is blue",
     r"La primera opción siempre es roja\. La segunda es azul"),
    (6808, 41020, "li", r"Se eliminar 3 monstros que não sejam Alvo",
     r"defeat 3 enemies other than the Regular Shooting Target, you must restart",
     r"derrotas a 3 enemigos distintos del Objetivo Ordinario, tendrás que reiniciar"),
    (10534, 46103, "td", r"^2 Frasco de Terrário$",
     r"^2(?: ×)? Terrarium Bottle", r"^2(?: ×)? Frasco de Terrario"),
    (7236, 27867, "li", r"não use o item agora",
     r"Wait until you speak to Helmut before using it", r"Espera a hablar con Helmut para usarlo"),
    (10381, 49672, "li", r"Você precisa remover sua Montaria",
     r"Spend all your skill points, dismount", r"Asigna todos tus puntos de habilidad, desmonta"),
    (10382, 49673, "li", r"repetir isso para os 12 lugares do mapa",
     r"Approach the 12 altars and place the Emotion or Inspiration Pieces",
     r"Acércate a los 12 altares y coloca los Fragmentos de Emoción o de Inspiración"),
    (11077, 50602, "block", r"evoluindo para Maestro",
     r"Alitea advances from Karnos", r"Alitea evoluciona de Karnos"),
    (73, 19413, "li", r"Inicia uma gravação sem necessidade de nomear o vídeo",
     r"Enable this option to choose a file name", r"Activa esta opción para elegir un nombre"),
    (73, 19413, "code", r"^Replay$", r"^Replay$", r"^Replay$"),
    (11068, 48923, "tr", r"Anterior\s+Mestres Taekwons", r"Previous\s+Star Emperor", r"Anterior\s+Emperador Estelar"),
    (11072, 52016, "tr", r"Anterior\s+Ninjas", r"Previous\s+Kagerou", r"Anterior\s+Kagerou"),
    (11073, 49751, "tr", r"Anterior\s+Ninjas", r"Previous\s+Oboro", r"Anterior\s+Oboro"),
    (6502, 49106, "td", r"^Reseta 4h da manhã$",
     r"^Resets at 4:00 a\.m\.$", r"^Se reinicia a las 04:00\.$"),
    (6502, 49106, "li", r"ligar os interruptores 2 e 4",
     r"turn on switches 2 and 4", r"enciende los interruptores 2 y 4"),
    (8936, 41365, "li", r"20 vezes o valor de CP do monstro",
     r"ATK is 20 times Miguel’s CP", r"ATQ de los discos es 20 veces el CP de Miguel"),
    (10564, 45996, "block", r"Usa uma Pedra para evoluir", r"1 Flame Stone to evolve Agni into Ador",
     r"1 Piedra de Llamas para que Agni evolucione a Ardor"),
    (10568, 45990, "block", r"Aumenta o dano base de Poço Venenoso",
     r"Increases damage by 30% for Venom Swamp", r"Aumenta un 30 % el daño de Pantano Venenoso"),
    (10565, 45986, "block", r"Usa uma Pedra para evoluir",
     r"Consume 1 Ice Stone to upgrade Aqua", r"Consume 1 Piedra del Agua para evolucionar a Aqua"),
    (8591, 52253, "block", r"A partir do nível 10, consome apenas 1 Alma",
     r"At skill level 10, it consumes just 1 Soul Energy",
     r"Al nivel 10, consume solo 1 de Energía del alma"),
    (8591, 52253, "block", r"5 segundos para usar Esma",
     r"After Eswhoo, you have 5 seconds to use Esma",
     r"Después de Eswhoo, tienes 5 segundos para usar Esma"),
    (10566, 49950, "block", r"Usa uma Pedra para evoluir",
     r"Consume 1 Lightning Stone to upgrade Ventus",
     r"Consume 1 Piedra del Trueno para evolucionar a Ventus"),
    (10567, 45999, "block", r"Atinge o oponente 7 vezes",
     r"Hits each affected enemy seven times", r"Golpea siete veces a cada enemigo alcanzado"),
    (84, 42661, "tr", r"Gato do Teleporte No\. 4.*20\.000z.*20\.000z",
     r"Teleport Cat No\.4.*20,000 zeny.*20,000 zeny", r"Gato teletransportador 5.*20\.000 zenys.*20\.000 zenys"),
    (8388, 40822, "li", r"Brasões de Honra podem ser trocados .* Strasse",
     r"Exchange your Schwartz's Honor Tokens.*with Strasse", r"Cambia tus Marcas de Honor de Schwartz.*con Strasse"),
    (8388, 40822, "li", r"Você receberá 1 das 4 missões abaixo",
     r"You receive one of the four quests below at random", r"Recibes al azar una de las cuatro misiones"),
    (9415, 39832, "td", r"^Reseta 4 da manhã$",
     r"^Resets at 4:00 a\.m\.$", r"^Se reinicia a las 04:00\.$"),
    (9415, 39832, "li", r"^2 Anel$", r"^2 Rings?$", r"^2 Anillos?$"),
    (9415, 39832, "li", r"^6 Anel$", r"^6 Rings?$", r"^6 Anillos?$"),
    (11069, 48925, "tr", r"Anterior\s+Espiritualistas", r"Previous\s+Soul Reaper", r"Anterior\s+Segador de Almas"),
    (11070, 48929, "tr", r"Anterior\s+Aprendizes", r"Previous\s+Super Novice", r"Anterior\s+Superprincipiante"),
    (11074, 48931, "block", r"raça Doram.*tamanho Pequeno",
     r"Doram race.*Small size category", r"raza Doram.*tamaño Pequeño"),
    (11115, 49743, "li", r"Você precisa remover sua Montaria",
     r"Spend all your skill points, dismount", r"Asigna todos tus puntos de habilidad, baja de tu montura"),
    (11115, 49743, "li", r"Existem 2 Poeiras e uma Fornalha",
     r"two «Dust» spots.*«Fire Pit»", r"dos puntos «Polvo».*«Hogar»"),
    (11071, 48928, "tr", r"Anterior\s+Justiceiros", r"Previous\s+Rebellion", r"Anterior\s+Rebelde"),
    (8596, 43205, "li", r"mesmo que já as tenha no inventário, você ainda precisará seguir",
     r"still need to visit the location the cat shows you",
     r"Si ya las tienes, igual debes ir al lugar que te indica Munchkin"),
)


def texts(tree, selector):
    if selector.startswith("link:"):
        suffix = "/" + selector.split(":")[1]
        elements = [node for node in tree.iter("a") if node.get("href", "").rstrip("/").endswith(suffix)]
    elif selector == "block":
        elements = tree.xpath(".//p|.//li|.//td")
    elif selector == "tr":
        return (" ".join(" ".join(cell.text_content().split()) for cell in row)
                for row in tree.iter("tr"))
    else:
        elements = tree.iter(selector)
    return (" ".join(e.text_content().split()) for e in elements)


def check(tree, selector, pattern, location):
    if not any(re.search(pattern, s, re.I) for s in texts(tree, selector)):
        raise ValueError(f"{location}: missing {pattern!r} in {selector}")


ITEM_QUANTITY = re.compile(r"^(\d+(?:[.,]\d{3})*)(?:\s*[×x]\s*|\s+)(?=[^\W\d_]|\[)")
ITEM_MODIFIER = re.compile(r"\[\s*[0-4]\s*\]|[+]\s*\d+")


def list_quantity(anchor):
    quantity = preceding_count(anchor)
    if quantity is not None:
        return quantity
    # The renderer moves the first quantity to its own column. Subsequent
    # ingredients and rewards can still have a count beside an item icon.
    for child in (anchor, *anchor.iterancestors()):
        parent = child.getparent()
        if parent is None or "wiki-list-content" not in parent.get("class", "").split():
            continue
        previous = child.getprevious()
        if previous is not None and (previous.tail or "").strip().isdecimal():
            return int(previous.tail.strip())
        if next(parent.iter("a"), None) is anchor:
            label = parent.getprevious()
            if label is not None and "wiki-list-label" in label.get("class", "").split():
                text = label.text_content().strip().rstrip("×").strip()
                return int(text) if text.isdecimal() else None
        break
    return None


def item_quantities(tree):
    quantities = Counter()
    for anchor in tree.iter("a"):
        item = item_id(anchor.get("href", ""))
        if not item:
            continue
        text = anchor.text_content().strip()
        # Collapsed equipment tables display the item name in their summary.
        # An accessible link label alone does not make the quantity visible.
        if anchor.get("aria-label", "").startswith(("Item details for ", "Ficha del objeto ")):
            panels = anchor.xpath('ancestor::details[1]/summary[1]')
            text = panels[0].text_content().strip() if panels else ""
        if not text:
            continue
        inside = ITEM_QUANTITY.match(text)
        outside = list_quantity(anchor)
        modifiers = tuple(ITEM_MODIFIER.findall(text))
        if inside or outside is not None or modifiers:
            quantities[item, inside[1] if inside else "", outside, modifiers] += 1
    return quantities


def check_coordinates(editions, originals, build):
    pages = sorted({page for page, _ in editions})
    slugs = article_slugs(pages)
    checked = 0
    missing = []
    checked_items = 0
    for page, slug in zip(pages, slugs, strict=True):
        source = json.loads((originals / f"{page}.json").read_text())
        tree = html.fromstring(source["html"])
        expected = Counter()
        for node in tree.xpath('//span[contains(concat(" ", normalize-space(@class), " "), " navi-copy ")]'):
            parts = [child.text_content().strip() for child in node if child.tag == "span"]
            if len(parts) == 3 and re.fullmatch(r"[a-zA-Z0-9_@-]{1,32}", parts[0]) and all(
                    re.fullmatch(r"\d{1,4}", n) for n in parts[1:]):
                point = tuple(parts)
                location = reviewed_coordinate(page, source["sourceRevision"], node, point)
                expected[f"/navi {location[0]} {location[1]}/{location[2]}"] += 1
        for locale in ("en", "es"):
            edition = editions[page, locale]
            tree = html.fromstring((build / locale / "wiki" / (slug + ".html")).read_text())
            article, = tree.xpath('//main//article[@class="article"]')
            if edition["sourceRevision"] != source["sourceRevision"]:
                raise ValueError(f"Wrong Portuguese revision: {page}/{locale}")
            actual = Counter(article.xpath('.//button[starts-with(@title,"/navi ")]/@title'))
            if actual != expected:
                missing.append((locale, page, dict(expected - actual), dict(actual - expected)))
            stored = html.fromstring((ROOT / "data/article-bodies" / edition["htmlFile"]).read_text())
            expected_items = item_quantities(stored)
            lost_items = expected_items - item_quantities(article)
            if lost_items:
                raise ValueError(f"Rendered item count, slot or refinement changed on {page}/{locale}: {dict(lost_items)}")
            checked_items += sum(expected_items.values())
            checked += sum(actual.values())
    if missing:
        raise ValueError(f"Coordinate discrepancies on {len(missing)} editions: {missing[:12]}")
    print(f"{len(editions)} rendered editions checked, including {checked} navigation commands and {checked_items} item quantities or modifiers.")


def article_slugs(pages):
    js = "import {articleSegment} from './src/lib/catalog.ts'; console.log(JSON.stringify(process.argv.slice(1).map(n=>articleSegment(Number(n)))))"
    return json.loads(subprocess.check_output(["node", "--input-type=module", "-e", js, *map(str, pages)], cwd=ROOT))


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path, help="Authorized Portuguese source cache")
    cli.add_argument("--build", type=Path, default=ROOT / ".next/server/app")
    args = cli.parse_args()
    editions = {(e["id"], e["locale"]): e for e in json.loads((ROOT / "data/translations.json").read_text())}
    slugs = article_slugs(c[0] for c in CASES)
    for slug, (page, rev, selector, pt, en, es) in zip(slugs, CASES, strict=True):
        source = json.loads((args.source / f"{page}.json").read_text())
        if rev and source["sourceRevision"] != rev:
            raise ValueError(f"Source revision changed: {page}. Recheck this mechanic.")
        check(html.fromstring(source["html"]), selector, pt, f"Portuguese source {page}")
        for locale, pattern in (("es", es), ("en", en)):
            edition = editions[page, locale]
            if edition["sourceRevision"] != source["sourceRevision"]:
                raise ValueError(f"Revision mismatch: {page}/{locale}")
            stored = html.fromstring((ROOT / "data/article-bodies" / edition["htmlFile"]).read_text())
            check(stored, selector, pattern, f"{locale}/{page} imported")
            built = html.fromstring((args.build / locale / "wiki" / (slug + ".html")).read_text())
            check(built.xpath("//main//article")[0], selector, pattern, f"{locale}/{page} rendered")
    archive_checks = {
        11075: ("Throw Kunai", "Arrojar Kunai"),
        11076: ("Gunslinger", "Pistolero"),
        11077: ("Troubadours", "Trovadores"),
    }
    for slug, labels in zip(article_slugs(archive_checks), archive_checks.values(), strict=True):
        for locale, archived_term in zip(("en", "es"), labels, strict=True):
            tree = html.fromstring((args.build / locale / "wiki" / (slug + ".html")).read_text())
            references = tree.xpath("//main//article//a[normalize-space(.)=$name]", name=archived_term)
            if not references or not all(link.xpath("ancestor::details[not(@open)]") for link in references):
                raise ValueError(f"Copied class facts escaped the archive: {locale}/{slug}")
    check_coordinates(editions, args.source, args.build)
    print(f"{len(CASES)} mechanics verified in Portuguese and both stored and rendered translations.")


if __name__ == "__main__":
    main()
