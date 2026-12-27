# Pruebas de Explorar en WebKit

Desde la carpeta de Neko, en macOS con las herramientas de Xcode y red, ejecuta el recorrido con un directorio de salida nuevo.

```sh
python3 -B Tests/Explore/check.py ../prueba-explorar --runtime ../compilacion-explorar --require-apple
```

El argumento `--require-apple` exige que el puente reciba una interpretación válida de Apple Intelligence en ambos tamaños. Se puede omitir si el equipo carece de este modelo. El informe distingue el estado del modelo al arrancar y el resultado de cada consulta. La prueba nunca llama a un proveedor de IA de pago.

El recorrido usa la app nativa con un punto de entrada de prueba, una ventana fuera de pantalla y el catálogo real. Cada ejecución recibe un identificador de paquete nuevo. Los dos perfiles son sintéticos y se eliminan al terminar. Leo tiene preferencias, favoritos, historial y títulos en su lista. Luna tiene otros gustos y la asistencia desactivada. Se omiten las credenciales del entorno y se detiene la prueba si detecta proveedores externos configurados.

Se capturan vistas de 1280 × 805 y 860 × 550. La prueba combina Acción y Fantasía, alterna entre todos y cualquiera, excluye Romance y elimina Comedia al tercer clic. Audita los años y episodios de las filas filtradas, recorre la cuadrícula, vuelve desde Mi lista y comprueba el aislamiento de combinaciones guardadas entre perfiles. También busca Frieren, recupera una búsqueda vacía y pide a Mika «Series de fantasía sin romance» con el intervalo de años ya aplicado.

También se cruzan el formato de serie, el tema Magia, el estudio parcial «Madho» y una nota mínima de 7. Se comprueban el orden de mayor a menor, que cada nota visible coincida con los datos redondeados a dos decimales, la visibilidad de la primera puntuación al dar foco a la tarjeta y la exclusión de títulos empezados.

La opción `--runtime` reutiliza la compilación de Swift si coinciden las fuentes, el ejecutable de prueba y el compilador. Los recursos se vuelven a copiar y firmar en cada ejecución. Para contrastar las vistas originales de 8.5, usa una copia de esa versión.

```sh
python3 -B Tests/Explore/check.py ../control-explorar --source ../Neko-8.5 --baseline --runtime ../compilacion-explorar
```

Consulta `summary.json` para ver los fallos y `report.jsonl` para revisar las mediciones y el estado visible. En cada etapa, `elapsed_ms` comprende la interacción y la espera hasta detectar el cambio en WebKit. Excluye la pausa posterior para las animaciones y la captura. Las cantidades de resultados del catálogo en vivo pueden cambiar.

## Motor de filtrado

Con Node.js se puede ejecutar la batería de consultas sobre todos los registros del índice local sin abrir la aplicación.

```sh
node --test Tests/Explore.test.cjs
```

Esta batería compara las ediciones completas devueltas por el motor con los resultados esperados para géneros, exclusiones, periodos, episodios, formatos, temporadas, notas y temas. También incluye casos de datos desconocidos, nombres alternativos, filtros guardados y preferencias por perfil. Las combinaciones son consultas de filtrado. Las inferencias reales de Apple Intelligence se comprueban por separado en el recorrido de WebKit.
