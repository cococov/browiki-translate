type ReferenceText = { title: string; description: string; markdown: string };

export const references: Record<number, Record<"es" | "en", ReferenceText>> = {
  64: {
    es: {
      title: "Clases",
      description: "Ramas de clase y progresión de personaje.",
      markdown: `## Progresión de clase

El nivel Base mide la progresión del personaje. El nivel de Clase permite obtener puntos de habilidad y puede ser requisito para cambiar de clase.

Antes de planificar una build, revisa la rama de tu personaje y las habilidades que se conservan al avanzar. Las ramas de clases expandidas no siguen la misma progresión que todas las clases principales.

Consulta el árbol de clases en bROWiki para ver las rutas disponibles en LATAM.`,
    },
    en: {
      title: "Classes",
      description: "Class branches and character progression.",
      markdown: `## Class progression

Base Level tracks your character’s progression. Job Level grants skill points and can be a requirement for changing jobs.

Before planning a build, check your character’s branch and which skills carry over as you advance. Expanded classes can follow a different progression from the main class branches.

See the class tree on bROWiki for the routes available in LATAM.`,
    },
  },
  66: {
    es: {
      title: "Atributos",
      description: "Estadísticas base y su papel en combate.",
      markdown: `## Estadísticas base

| Atributo | Qué afecta, entre otros valores |
| --- | --- |
| STR | Ataque físico con muchas armas cuerpo a cuerpo y capacidad de carga |
| AGI | Velocidad de ataque y evasión (FLEE) |
| VIT | HP máximo y defensa física |
| INT | Ataque mágico y SP máximo |
| DEX | Precisión (HIT), casteo variable y ataque de muchas armas a distancia |
| LUK | Crítico (CRIT) |

Las habilidades pueden tener fórmulas propias. Consulta el detalle de la habilidad antes de decidir qué atributo priorizar en tu build.`,
    },
    en: {
      title: "Stats",
      description: "Base stats and what they affect in combat.",
      markdown: `## Base stats

| Stat | Selected effects |
| --- | --- |
| STR | Physical attack with many melee weapons and carrying capacity |
| AGI | Attack speed and evasion (FLEE) |
| VIT | Max HP and physical defense |
| INT | Magic attack and max SP |
| DEX | Accuracy (HIT), variable cast time, and attack with many ranged weapons |
| LUK | Critical rate (CRIT) |

Individual skills can have their own formulas. Check the skill details before deciding which stat to prioritize in your build.`,
    },
  },
  67: {
    es: {
      title: "Habilidades",
      description: "Casteo, delay y recarga de habilidades.",
      markdown: `## Tiempos de una habilidad

- **Casteo:** tiempo antes de ejecutar la habilidad. Si tiene una parte fija y una variable, cada una se reduce por mecanismos distintos.
- **Delay global:** tiempo tras la ejecución durante el que afecta el uso de otras habilidades.
- **Recarga o cooldown:** tiempo que debe pasar antes de volver a usar esa misma habilidad.

Para comparar una rotación, revisa qué temporizador limita cada paso. Reducir el delay global puede ayudar a alternar habilidades aunque la primera siga en recarga.`,
    },
    en: {
      title: "Skills",
      description: "Cast time, after-cast delay, and skill cooldown.",
      markdown: `## Skill timing

- **Cast time:** the time before a skill takes effect. Fixed and variable cast time can be reduced in different ways.
- **After-cast delay:** a shared delay after using a skill that affects when other skills can be used.
- **Cooldown:** the time before that particular skill can be used again.

When comparing rotations, check which timer limits each step. Reducing after-cast delay can help you alternate between skills while the first one is still on cooldown.`,
    },
  },
  77: {
    es: {
      title: "Monstruos",
      description: "Razas, tamaños y propiedades elementales.",
      markdown: `## Cómo leer la ficha de un monstruo

Compara **raza**, **tamaño** y **elemento** por separado. Una carta que aumenta el daño contra una raza y una que aumenta el daño contra un elemento pueden aplicar a objetivos distintos.

El tamaño también puede afectar el daño de un arma. Para comparar elementos, busca el nivel de la propiedad defensiva del monstruo además de su nombre.`,
    },
    en: {
      title: "Monsters",
      description: "Races, sizes, and elemental properties.",
      markdown: `## Reading a monster’s stats

Check **race**, **size**, and **element** separately. A card that boosts damage against a race can apply to different targets than one that boosts damage against an element.

Size can also affect weapon damage. When comparing elements, check the level of the monster’s defensive property as well as its element.`,
    },
  },
  88: {
    es: {
      title: "Grupo del Edén",
      description: "Ingreso, misiones y equipo del Edén.",
      markdown: `## Acceso al Edén

Habla con la Oficial del Edén en una ciudad para entrar. Registra a tu personaje con Lenore para obtener el Emblema del Edén.

[![Lenore en la sede del Grupo del Edén](https://media.browiki.org/f/f9/Valhalla2.png)](https://browiki.org/wiki/Arquivo:Valhalla2.png)

Los instructores orientan sobre el equipo y los tablones del vestíbulo reúnen misiones diarias. Consulta la guía original para comprobar qué misiones corresponden al nivel de tu personaje.`,
    },
    en: {
      title: "Eden Group",
      description: "Joining the Eden Group and finding quests and equipment.",
      markdown: `## Entering Eden

Speak to an Eden officer in a town to enter. Register your character with Lenore to receive the Eden Group Mark.

[![Lenore at the Eden Group headquarters](https://media.browiki.org/f/f9/Valhalla2.png)](https://browiki.org/wiki/Arquivo:Valhalla2.png)

Instructors can help with equipment and the lobby boards list daily quests. Check the original guide to see which quests are available at your character’s level.`,
    },
  },
  89: {
    es: {
      title: "Instancias",
      description: "Requisitos de entrada y tiempos de reutilización.",
      markdown: `## Antes de entrar

Revisa el nivel mínimo, las misiones previas y quién debe iniciar el acceso. Los requisitos dependen de cada instancia.

Distingue el límite de tiempo para completar la instancia de la espera para volver a entrar. Usa la tabla de bROWiki para abrir la guía de la instancia que quieres hacer.`,
    },
    en: {
      title: "Instances",
      description: "Entry requirements and instance cooldowns.",
      markdown: `## Before entering

Check the minimum level, prerequisite quests, and who needs to start the instance. Requirements vary by instance.

The time limit inside an instance is different from the cooldown before you can enter again. Use the bROWiki index to find the guide for the specific instance you plan to run.`,
    },
  },
  103: {
    es: {
      title: "Refinamiento",
      description: "Materiales y riesgo al refinar equipo.",
      markdown: `## Antes de refinar

El material depende del nivel del arma o equipo y de su refinamiento actual. Comprueba los requisitos del tramo que quieres alcanzar.

Según el material y el tramo, fallar puede costarte niveles de refinamiento o el equipo. Revisa la penalización y la probabilidad del intento en la tabla del original antes de confirmarlo.`,
    },
    en: {
      title: "Refinement",
      description: "Materials and risks when refining equipment.",
      markdown: `## Before refining

The material you need depends on the weapon or equipment level and its current refine level. Check the requirements for the level you want to reach.

Depending on the material and level, failure can lower the refine level or destroy the item. Check the original guide for the chance of success and the failure penalty before confirming the attempt.`,
    },
  },
};
