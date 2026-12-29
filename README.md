# NIMBUS LAB · TEMPEST

Actualización de AERIS · Storm Refinement. El navegador genera la nube, la luz, el sonido y el vuelo con WebGL 2, JavaScript y Web Audio. Todo se ejecuta en el dispositivo.

## Instalación

Descomprime y sube el contenido a la carpeta publicada en GitHub Pages, con `index.html` en la raíz. Para una prueba local, ejecuta `python3 -m http.server 8000` en esa carpeta y abre `http://localhost:8000/`. Abrir el HTML como archivo local impide usar el Worker.

En Safari, abre el sitio por HTTPS y usa **Compartir → Agregar a inicio**. Abre el icono con conexión y espera a que el diagnóstico muestre **Uso sin conexión · Listo**. Para actualizar desde una versión anterior, deja terminar la descarga, cierra las pestañas del sitio y la app instalada y vuelve a abrirla. Cada publicación requiere una versión distinta en `sw.js`.

## Primer recorrido

- Toca el nombre de la nube para abrir **Atmósfera**. El panel recuerda la pestaña durante la sesión. **Explorar** confirma escenario, familia y semilla. El dado superior cambia solo la semilla activa. **Original V1** recupera el cúmulo 782531 con luz dorada.
- En **Rayos**, la actividad empieza apagada. Los niveles 1 a 10 regulan los grupos de descargas. Bloom, alcance, grosor y longitud se ajustan por separado. **Reducir destellos** limita frecuencia, energía y simultaneidad incluso en el nivel 10.
- **Orbit** permite girar con un dedo y desplazar y acercar con dos. **Sun** mueve el Sol o la Luna. **Fly** recorre la formación. En **Paper** arrastra para pilotar, suelta para estabilizar y toca el ojo para cambiar de vista. El panel mantiene el avión en posición.
- **Vuelo** controla el viento. **Agua** regula la condensación al cruzar vapor y permite desactivar la humedad de la lente y el papel. Activa el sonido en **Audio**. **Genesis** permite acelerar el crecimiento y la disipación.

## Técnica y límites

- Hasta cuatro descargas comparten un atlas de iluminación. El límite baja a tres en Performance, dos con efectos reducidos y una con reducción de destellos. El resplandor eléctrico se procesa aparte del Sol y del historial temporal. Los truenos usan distancia a escala, retardo, panorama estéreo y hasta ocho voces.
- La refracción usa la escena ya dibujada. Los reflejos fuera de campo, la neblina y el papel húmedo son aproximaciones. La cobertura es una estimación geométrica. Hay espacio para 1,024 gotas y un límite adaptativo de 640 para nuevas apariciones.
- El lienzo usa la superficie disponible y los controles respetan las áreas seguras. iOS conserva el control de las zonas reservadas al sistema.
- Pruebas locales con OpenGL ES por software, Chromium integrado y eventos simulados de interacción, audio, caché y recuperación gráfica. Al alternar entre una y dos salidas de color, la diferencia máxima observada en el fotograma posterior fue de 2 sobre 255 por canal. Variar solo la energía eléctrica no alteró ese fotograma.
- Falta validar el aspecto, el borde inferior en modo instalado y el rendimiento sostenido en Safari de un iPhone 14 Pro Max.
