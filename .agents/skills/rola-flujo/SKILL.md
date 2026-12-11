---
name: rola-flujo
description: Coordina el desarrollo desde un título o tarjeta de Evolv y las tareas de exploración, implementación, revisión y entrega en este proyecto ROLA.
---

Lee las instrucciones del checkout y la skill evolv. Si solo recibes un título, consulta board y get para resolver la tarjeta. Ante varios candidatos solicita el identificador. Obtén criterios verificables del contexto y del código. En Refinamiento guarda el plan y respeta la aprobación de Evolv. Si la tarjeta está autorizada implementa y registra el resultado con la versión vigente.

Delega explícitamente a los agentes especializados cuando haya trabajo independiente que requiera interpretación. Usa rola_explorar para una búsqueda amplia o lote editorial acotado, rola_resolver para implementar un plan delimitado o diagnosticar un fallo no trivial y rola_revisar para revisión independiente de permisos, persistencia, decoder o contratos con consecuencias serias. Si el principal ya está resolviendo el problema complejo conserva el diseño y delega una unidad independiente. Reutiliza un hijo cuando continúe el mismo asunto. Usa contexto nuevo, sin historial heredado cuando el cliente lo permita. Entrega solo objetivo, checkout, base, rutas, criterios y permisos. Asigna un solo escritor por archivo.

Para buscar una cadena, validar, consultar CI o publicar un PR ya definido usa directamente scripts y conectores de rola-impacto, rola-validar-cambio, rola-jenkins y rola-ship, según el alcance. Ejecuta pruebas antes de gastar un turno en diagnosticar. Devuelve al principal estado, SHA, rutas y extracto del fallo. Acude a rola-design-system, rola-referencias-latam y rola-contratos cuando corresponda. Usa Astra solo cuando la ambigüedad o el impacto requieran juicio adicional. Mantén las etapas de aprobación, publicación y despliegue acordadas para la tarjeta.
