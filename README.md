# NIMBUS LAB · SPECTRA 1.1

Actualización de iluminación sobre la revisión `0543c16` de IzayTO/NIMBUS. La aplicación sigue siendo estática y utiliza WebGL 2.

## God Rays

Abre **Atmósfera → Luz**. En NATURAL el deslizador está debajo del escenario. En VOID y CHROMA entra en **Óptica**. El botón circular de la derecha restablece el 100 %. Los tres modos comparten el ajuste y lo guardan en el dispositivo si el navegador permite almacenamiento local.

- **0 %** omite el cálculo de los haces. El disco solar, su halo y los destellos de lente conservan sus controles.
- **100 %** mantiene la respuesta original de NATURAL y es el valor inicial.
- **200 %** refuerza el contraste de los haces con una transición suave en las altas luces.

Para verlos, usa **Sun** y coloca la fuente detrás de un borde recortado o una abertura. Con luz frontal, cielo despejado o sombra uniforme puede no haber haces visibles.

## Cambios técnicos

La envoltura de SPECTRA provenía de una franja de luz que seguía el campo de densidad fuera de la nube visible. VOID y CHROMA ahora consultan el atlas solar a lo largo del trayecto entre la cámara y la nube. Se compara la visibilidad del Sol con la de un punto lateral alternando los lados en cada paso. Esta aproximación destaca las aberturas entre sombras sin iluminar todo el contorno. El halo circular se calcula por separado.

Los cambios del deslizador limitan el historial temporal en la dirección de la luz. Se mantienen las muestras del volumen, los tres perfiles y la resolución adaptativa. No se añaden pases gráficos ni texturas.

## Instalación y comprobaciones

Sube el contenido del ZIP a GitHub Pages con `index.html` en la raíz. Tras la primera carga con conexión, cierra todas las pestañas y la PWA del sitio y vuelve a abrirla para activar la caché `spectra-5.1.0`.

Se comprobó la sintaxis de JavaScript y se enlazaron 11 programas GLSL en Mesa OpenGL ES. A 100 % las comparaciones RGB con SPECTRA coincidieron en los siete escenarios NATURAL en Balanced y en Hora dorada en los tres perfiles a 171 × 125. Se probaron los extremos, el contraluz, la respuesta al color solar, el negro de VOID y la estabilidad temporal. Se verificaron los controles en siete tamaños de ventana y el guardado en Chromium. La recuperación de WebGL y los eventos de caché se probaron mediante simulación.

La validación gráfica fue numérica. La apariencia final, los gestos, la PWA y el rendimiento sostenido en Safari quedan pendientes de prueba en un iPhone físico.
