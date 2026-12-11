---
name: rola-flujo
description: Coordina el desarrollo desde un título o tarjeta de Evolv y las tareas de exploración, implementación, revisión y entrega en este proyecto ROLA.
---

Lee las instrucciones del checkout y la skill evolv. Si solo recibes un título, consulta board y get para resolver la tarjeta. Ante varios candidatos solicita el identificador. Obtén criterios verificables del contexto y del código. En Refinamiento guarda el plan y respeta la aprobación de Evolv. Para una tarjeta autorizada, «implementar» incluye por defecto publicar el PR, integrarlo con CI verde, verificar la publicación y cerrar Evolv con la evidencia. Un límite explícito como «solo local», «hasta el PR» o «sin deploy» prevalece; si el merge dispara producción, «sin deploy» termina antes del merge.

Delega explícitamente a los agentes especializados cuando haya trabajo independiente que requiera interpretación. Usa rola_explorar para una búsqueda amplia o lote editorial acotado, rola_resolver para implementar un plan delimitado o diagnosticar un fallo no trivial y rola_revisar para revisión independiente de permisos, persistencia, decoder o contratos con consecuencias serias. Si el principal ya está resolviendo el problema complejo conserva el diseño y delega una unidad independiente. Reutiliza un hijo cuando continúe el mismo asunto. Usa contexto nuevo, sin historial heredado cuando el cliente lo permita. Entrega solo objetivo, checkout, base, rutas, criterios y permisos. Asigna un solo escritor por archivo.

Al completar la implementación inicia automáticamente un único subagente rola_entregar con contexto nuevo. Entrega identificador de tarjeta, checkout, rama/SHA, base, evidencia de pruebas, captura si aplica y límite. Este encargo solicita explícitamente la delegación y abarca todas las etapas restantes. Reutiliza el mismo hijo para el seguimiento; una consulta de estado no justifica otro agente. Si el cliente carece de subagentes o un paso requiere el navegador del principal, el coordinador asume ese paso y continúa. Solo interrumpe por un límite solicitado, aprobación obligatoria pendiente o bloqueo concreto.

El procedimiento de entrega y cierre vive en rola-ship. Usa rola-design-system, rola-referencias-latam y rola-contratos cuando corresponda.
