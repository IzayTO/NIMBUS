# NIMBUS LAB · AERIS — Storm Refinement

WebGL 2, JavaScript y Web Audio. La nube, el avión y el sonido se calculan en el dispositivo. El proyecto funciona sin dependencias externas ni compilación.

## Primer recorrido

1. Toca el nombre de la nube en la barra inferior para abrir **Atmósfera**. Elige **Atardecer** y pulsa **Explorar**. Para recuperar el cúmulo inicial con luz dorada, usa **Original V1** (semilla 782531).
2. Abre **Atmósfera** y mueve **Relámpagos**. El nivel 0 apaga las descargas y es el valor inicial. Los pasos 1 a 10 regulan la actividad en la misma nube. **Reducir destellos** suaviza las pulsaciones y aumenta las pausas. Ambos ajustes se aplican de inmediato. El sonido se activa por separado.
3. Toca el **dado** de la barra superior para cambiar solo la semilla de la familia activa. Puedes consultar o introducir el número en **Atmósfera**. La formación se prepara en segundo plano. El dado se desbloquea al terminar.
4. Elige **Paper**. Arrastra hacia arriba para subir, hacia abajo para descender y a los lados para virar. Suelta para estabilizarte. El avión recibe ayuda para regresar al acercarse al límite calculado para cada formación. El ojo alterna entre primera y tercera persona. Abrir **Atmósfera** interrumpe temporalmente el vuelo.

**Orbit** permite girar con un dedo y combinar desplazamiento y pellizco con dos. **Sun** mueve el Sol o la Luna. **Fly** mantiene el vuelo guiado. En escritorio usa rueda, arrastre derecho para desplazar, WASD o flechas para pilotar, C para cambiar de cámara, H para ocultar los controles y R para reiniciar.

## Instalación

Descomprime el ZIP. Sube su contenido al directorio publicado en GitHub Pages con `index.html` en la raíz. Para probarlo en escritorio, ejecuta `python3 -m http.server 8000` en esa carpeta y abre `http://localhost:8000/`.

En Safari, abre la página por HTTPS y comprueba **Uso sin conexión · Listo** en el diagnóstico. Si la agregas a la pantalla de inicio, ábrela una vez con conexión desde su icono. Al actualizar, deja terminar la instalación y cierra todas las pestañas y la app antes de reabrir. El Service Worker reemplaza la caché de esta ruta al activarse.

## Cambios y límites

- Se conserva una sola formación volumétrica con autosombra, erosión y dispersión. Las descargas ramificadas se generan en 3D. Un atlas de luz por descarga aproxima la absorción y la dispersión. El canal se atenúa según la nube que lo oculta y el historial temporal se corrige durante el destello.
- Las gotas se forman al cruzar humedad del volumen, se fusionan, se deslizan y se evaporan individualmente. Sus normales desvían la imagen ya compuesta. Los reflejos fuera de campo son aproximados. La cobertura del diagnóstico es una estimación geométrica.
- La asistencia de vuelo opera a pasos de 1/120 s y las alas se flexionan por separado. Los perfiles Performance, Balanced y Cinematic ajustan la carga gráfica. El diagnóstico mide la cadencia de fotogramas.
- Las pruebas incluyeron OpenGL ES por software y eventos simulados de navegador, audio, caché y recuperación de contexto. Queda por evaluar el aspecto visual y el rendimiento sostenido en Safari del iPhone 14 Pro Max.
