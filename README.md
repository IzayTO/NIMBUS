# NIMBUS LAB · SPECTRA

Actualización de PRISM 1.1 sobre la revisión `2b7f124` de IzayTO/NIMBUS. Aplicación estática con WebGL 2 y recursos locales.

## Atmósfera → Luz

- **NATURAL** abre con Hora dorada en la primera visita y conserva los siete escenarios originales.
- **VOID** combina fondo negro, Sol blanco y un rebote local ligeramente frío. Mueve el Sol con **Sun**. Para ver solo las descargas, sube **Rayos → Actividad** y baja **Luz → VOID → Niveles → Intensidad solar** al 0 %. El rebote se extingue con la fuente y entre descargas la escena queda negra. La actividad eléctrica empieza apagada al recargar.
- **CHROMA** empieza en Lavender. **Vincular colores** deriva un ambiente más suave del tono solar. Desactívalo para ajustar Sol y Ambiente por separado. El círculo multicolor abre el selector personalizado. En **Niveles** puedes regular la fuente, el ambiente, la saturación y el halo. **Óptica** conserva los cinco estilos de PRISM OPTICS.

En la primera visita a un modo se heredan la dirección de la fuente y los ajustes ópticos actuales. Después se guardan por modo en el almacenamiento local del sitio, si está disponible. Cambiar de luz conserva la semilla y la cámara. Paper Studio usa luz neutra en su vista previa para poder reconocer la tinta incluso con el Sol apagado. Durante el vuelo se aplica la iluminación elegida.

## Renderizado

Los colores pasan de sRGB a luz lineal al editar. La luz directa, el relleno y el cielo intervienen por separado en la dispersión y la composición HDR. Los relámpagos mantienen su propio color. En VOID, los haces se aproximan con la densidad local y el atlas de sombra dentro del presupuesto de muestras de aire. El halo se desvanece con la distancia angular. El historial de color limita los residuos al editar la luz. Se conservan la resolución adaptativa, las muestras de nube y los perfiles originales.

## Instalación y pruebas

Sube el contenido a GitHub Pages con `index.html` en la raíz. Para probar en local, ejecuta `python3 -m http.server 8000` y abre `http://localhost:8000/`. La primera carga requiere conexión. La caché es `spectra-5.0.0`. Tras actualizar, cierra las pestañas y la PWA del sitio y vuelve a abrirla para activar la nueva versión. Borrar los datos del sitio elimina los ajustes y el diseño guardado.

- Se validaron JavaScript y los 11 programas GLSL con Mesa OpenGL ES. En pruebas numéricas se comprobó negro RGB cero en cielo vacío, el halo, los cinco estilos, los tonos vinculados e independientes, las descargas y el vuelo con agua.
- Se compararon los siete escenarios de NATURAL en Balanced y Hora dorada en los tres perfiles con PRISM 1.1 a 171 × 125. La mayor diferencia fue de 2 niveles sobre 255 en Cinematic. En 540 cambios de iluminación con cámara fija se mantuvo el número de pases sin recompilar programas ni crear texturas.
- Se verificaron los controles en siete tamaños de ventana, el guardado y los cambios de semilla. Se simuló la recuperación del contexto y se comprobó la caché con eventos del Service Worker y el servidor local detenido tras la instalación.

Quedan por validar en un iPhone 14 Pro Max físico la apariencia, el tacto, Safari, la PWA instalada y el rendimiento sostenido.
