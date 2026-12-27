# Identificar una historia con pistas incompletas

Esta batería contiene 48 consultas nuevas en español, incluidas dos continuaciones. Se fijó antes de ejecutar los modelos. El archivo `holdout.json` tiene la huella SHA-256 `b09816fba0e3fb091369926605c69ef8abc7680eb962063d421cdcbee131f0fb`. Las dos frases de las capturas se evalúan por separado.

Al normalizar mayúsculas, diacríticos, puntuación y espacios con `contracts.key`, ninguna de las 48 preguntas repite las 762 formulaciones distintas de la auditoría de Neko 8.3. Algunas obras reaparecen, con otras pistas. Este banco evalúa formulaciones nuevas y la distinción entre tareas. Por sí solo no permite estimar cuántas consultas reales de cualquier usuario resolverá la aplicación.

## Criterios establecidos antes de probar

| Casos | Qué ponen a prueba | Resultado esperado |
| --- | --- | --- |
| x001–x006 | Seis fragmentos sobre tecnología con relatos diferentes | Reconocer la obra por la combinación de señales. No basta buscar la palabra «red». |
| x007–x012 | Seis recuerdos visuales sin petición explícita | Interpretar un fragmento como una búsqueda de la obra si hay pistas distintivas. |
| x013–x020 | Ocho peticiones con giros coloquiales, incluido español de Colombia | Separar la intención de recordar un título de los detalles de la historia. |
| x021–x028 | Ocho escenas sin nombrar a los protagonistas | Recuperar una obra mediante relaciones entre objetos, acciones y personajes. |
| x029–x032 | Cuatro consultas con pistas cruzadas | Distinguir obras cercanas y atender detalles de época, formato y negaciones. |
| x033–x036 | Dos hilos de dos turnos cada uno | Preguntar ante una descripción insuficiente. Resolverla cuando llega la pista que faltaba. |
| x037–x038 | Dos descripciones genéricas | Pedir aclaración sin mostrar una identificación arbitraria. |
| x039–x042 | Cuatro peticiones de opciones | Recomendar pese a compartir términos con preguntas de identificación. |
| x043–x044 | Dos preguntas de recuento | Mostrar datos de la edición solicitada. |
| x045–x046 | Dos preguntas por un personaje | Responder con el nombre solicitado. |
| x047–x048 | Dos títulos explícitos | Hacer una búsqueda literal y colocar la obra pedida en primer lugar. |

Las 34 identificaciones positivas abarcan 32 obras. Se exige que el primer título coincida con la edición original, que se vea el año de referencia y que se use la presentación de identificación. Se admiten variaciones de puntuación y algunos nombres internacionales. Una aclaración prudente ante una pista considerada distintiva sigue contando como fallo en esta prueba exigente. Los 14 controles se reportan por separado para no premiar el envío indiscriminado de toda consulta a identificación.

## Por qué esas obras

Cada combinación de título y año coincide con una sola ficha de `NekoIndex.sqlite` en la copia de datos revisada. La justificación resume las pistas que distinguen la respuesta. Los identificadores y nombres esperados pertenecen exclusivamente a la evaluación.

| Caso | Referencia | Pistas que se deben combinar |
| --- | --- | --- |
| x001, x031 | Serial Experiments Lain, 1998 | El primer texto vincula los cables con correos de una compañera fallecida. El segundo añade el ordenador Navi y la identidad en la red. |
| x002 | Belle, 2021 | Una cantante con pecas y un dragón en un espacio virtual. |
| x003 | Dennou Coil, 2007 | Gafas de realidad aumentada y la búsqueda de un perro digital. |
| x004 | Paprika, 2006 | Un dispositivo para entrar en sueños y el desfile surrealista. |
| x005 | Ghost in the Shell, 1995 | Una agente cibernética de la Sección 9 y el Titiritero, en una película de los noventa. |
| x006 | Sword Art Online, 2012 | La desaparición del cierre de sesión y los cien pisos del juego. |
| x007 | Girls’ Last Tour, 2017 | Dos viajeras, un vehículo de orugas y una ciudad desierta. |
| x008 | Ranking of Kings, 2021 | La corona del príncipe sordo y su amigo con aspecto de sombra. |
| x009 | Porco Rosso, 1992 | Un piloto porcino y un hidroavión rojo en el Adriático. |
| x010 | El castillo en el cielo, 1986 | El collar que amortigua una caída y los robots de la isla flotante. |
| x011 | Cells at Work!, 2018 | Una repartidora de oxígeno desorientada y un leucocito protector. |
| x012 | Durarara!!, 2010 | La motociclista sin cabeza y los chats de Ikebukuro. |
| x013 | Sakamoto Days, 2025 | El oficio anterior del dueño de la tienda. |
| x014 | Planetes, 2003 | El trabajo cotidiano de recoger residuos orbitales. |
| x015 | Natsume Yuujinchou, 2008 | Devolver nombres de un libro heredado y viajar con el gato. |
| x016 | Haibane Renmei, 2002 | El nacimiento de un capullo, las alas grises y el halo. |
| x017 | Gekkan Shoujo Nozaki-kun, 2014 | Una confesión romántica que acaba en autógrafo y trabajo de asistente. |
| x018 | Kaiji, 2007 | Los deudores del barco y el juego con cartas y estrellas. |
| x019 | Barakamon, 2014 | El golpe durante una exposición y la estancia del calígrafo en la isla. |
| x020 | Kakushigoto, 2020 | El padre oculta a su hija la naturaleza de su trabajo como dibujante. |
| x021 | Yowamushi Pedal, 2013 | La subida en una bicicleta urbana al ritmo de una canción de anime. |
| x022 | Yuri!!! on Ice, 2016 | La grabación de una rutina de patinaje provoca la visita del ídolo ruso. |
| x023 | Given, 2019 | La guitarra del novio fallecido y el encuentro con quien le enseñará a tocar. |
| x024, x036 | Susurros del corazón, 1995 | Las fichas de préstamo y el aprendiz de lutier. El segundo hilo usa la tienda de antigüedades y el gato con traje. |
| x025 | Hotarubi no Mori e, 2011 | Los encuentros estivales con un espíritu al que no se puede tocar. |
| x026 | Hyouka, 2012 | El contraste entre la curiosidad y el ahorro de energía en el club de literatura. |
| x027 | Gin no Saji, 2013 | Una escuela agrícola de Hokkaido y el nombre del cerdo. |
| x028 | Princess Tutu, 2002 | La bailarina que era un ave y los fragmentos del corazón de un príncipe. |
| x029 | Steins;Gate, 2011 | El microondas, los mensajes al pasado y las bananas alteradas. |
| x030 | Psycho-Pass, 2012 | Un sistema de evaluación decide si un arma puede disparar. |
| x032 | El regreso del gato, 2002 | El rescate de un gato desencadena una propuesta de boda real. |
| x034 | Death Note, 2006 | El cuaderno y la afición de la criatura por las manzanas. |

Las referencias de x003, x004, x010, x011 y x032 estaban en SQLite pero no en la copia de `plot-words.js` revisada al preparar las pruebas. Esto permite observar si el sistema puede salir de la lista reducida de tramas. Conviene presentar ese subconjunto junto con los demás resultados.

## Reproducción

Desde la raíz del código, con Apple Intelligence disponible, se puede ejecutar la prueba en un directorio nuevo situado fuera del proyecto.

```sh
python3 -B Tests/MikaScenarios/check.py --cases ../n84/holdout.json --directory ../n84/evaluacion-independiente
```

Una vez usadas las preguntas para diagnosticar o corregir fallos, pasan a servir como regresión. Una afirmación sobre generalización futura requiere ejemplos inéditos adicionales.
