# NIMBUS LAB · PRISM 1.1

Actualización de PRISM sobre la revisión `738abbb` de IzayTO/NIMBUS. Funciona en el dispositivo con WebGL 2, Canvas 2D y Web Audio.

## Uso

- **Paper → Vuelo**. El POV de primera persona conserva el encuadre original al 100 % y permite ver un 20 % más de ancho y alto a la misma distancia. El cambio es progresivo. La cámara de seguimiento conserva su perspectiva.
- **Vuelo → Estelas de condensación**. Están apagadas al inicio. Actívalas y toca el ojo para pasar a tercera persona. Prueba un giro al salir de una zona húmeda durante Hora dorada. En primera persona, las puntas y la trayectoria suelen quedar detrás de la cámara.
- **Vuelo → Paper Studio → Hoja**. Dibuja con un dedo. Con dos puedes desplazar y ampliar hasta el 500 % en un solo gesto. Un doble toque vuelve a encuadrar la hoja. En escritorio también puedes usar la rueda. El zoom y las guías solo afectan la vista. **Aplicar** guarda la hoja original de 1024 × 825 en IndexedDB bajo el mismo sitio. La flecha de regreso conserva el borrador durante la sesión.

## Decisiones técnicas

La extinción en el tramo entre la cámara y cada superficie del papel disminuye un 27 % en primera persona y un 35 % en tercera. La absorción y la luz dispersada se integran juntas. Una nube muy densa todavía puede ocultar el avión. El campo de densidad y las muestras del volumen principal se conservan.

Cada punta deformada emite una cinta de hasta 80 segmentos en coordenadas del mundo. El viento desplaza el vapor ya emitido. La humedad, la velocidad y las maniobras modulan su forma y duración. Es una aproximación visual. La iluminación y la oclusión se estiman por nodo con los campos existentes. Se reutiliza la profundidad del papel antes de la refracción del agua y los reflejos de lente. El efecto añade como máximo dos llamadas de dibujo y ninguna al desactivarlo.

## Instalación y comprobaciones

Sube el contenido del ZIP con `index.html` en la raíz a GitHub Pages. Para probar en local usa `python3 -m http.server 8000` y abre `http://localhost:8000/`. La primera carga requiere conexión. Espera a que el diagnóstico indique **Uso sin conexión · Listo**. Si actualizas una instalación, cierra las pestañas y la aplicación tras cargar la nueva caché `prism-4.1.0` y vuelve a abrirla. Borrar los datos del sitio elimina el dibujo.

Se comprobó la sintaxis de JavaScript y el enlace de los 11 programas de shaders en OpenGL ES con Mesa. Se comparó Hora dorada con PRISM en los tres perfiles. Se comprobaron ambas cámaras, las puntas, la deriva, las inmersiones, el agua y los cinco estilos ópticos. Se probaron gestos simulados y guardado en Chromium integrado en vertical y horizontal. Se simularon la recuperación del contexto y los eventos del Service Worker con recursos locales y el servidor detenido tras la instalación.

Queda por verificar en un iPhone físico la experiencia táctil, Safari y la PWA instalada, la apariencia final y el rendimiento sostenido.
