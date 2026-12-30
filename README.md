# NIMBUS LAB · PRISM

Basado en TEMPEST del repositorio IzayTO/NIMBUS, revisión `b69ed53`. La escena, el vuelo, el dibujo y el audio se procesan en el dispositivo con WebGL 2, Canvas 2D y Web Audio.

## Instalación

Sube el contenido descomprimido a GitHub Pages con `index.html` en la raíz. Para probar en una computadora, ejecuta `python3 -m http.server 8000` dentro de la carpeta y abre `http://localhost:8000/`. Abrir el HTML directamente desde Archivos impide cargar los módulos y el Worker.

En Safari usa **Compartir → Agregar a inicio**. Abre la app con conexión y espera a que el diagnóstico muestre **Uso sin conexión · Listo**. Si vienes de TEMPEST, deja que se instale la nueva caché, cierra las pestañas y la app, y vuelve a abrirla. El encabezado de Atmósfera identifica la versión PRISM.

## Primer vuelo

- **Vuelo → Paper Studio** abre la hoja. Las zonas sombreadas quedan ocultas. Dibuja con el dedo, cambia a **Avión** y arrastra para revisar las dos caras. **Aplicar** guarda el diseño en este dispositivo. La flecha de regreso conserva el borrador solo durante la sesión.
- En **Paper**, arrastra para dirigir y toca el ojo para cambiar la cámara. Prueba **Vuelo → Velocidad de vuelo** al 50 % con **Flexibilidad de alas** a 1.5×. El viento y la atmósfera mantienen su propio reloj.
- En **Agua**, ajusta por separado condensación, tamaño y permanencia. Para ver el agua a contraluz al salir de la nube, prueba 100 %, 1.25× y 3×. La humedad se forma al atravesar vapor. La permanencia ralentiza la evaporación y aumenta la adherencia, aunque el aire aún puede desprender las gotas.
- En **Luz**, activa **Destellos de lente** y elige Natural, Prismatic, Aperture, Anamorphic o Vintage. Usa **Sun** para sacar el Sol del borde de la nube. Los reflejos empiezan apagados. **Rayos → Reducir destellos** suprime los reflejos eléctricos de lente y limita la intensidad óptica.
- El dado superior cambia únicamente la semilla. Las pestañas conservan los ajustes al cambiar la formación. **Original V1** restablece la escena. Para quitar el dibujo usa **Restaurar papel original** y confirma con **Aplicar**.

## Decisiones y límites

- El shader del papel integra absorción, dispersión y luz eléctrica solo entre la cámara y cada fragmento deformado. Comparte el volumen y los atlas de TEMPEST. Usa de 4 a 13 muestras según perfil y cámara. Las alas, el agua y los reflejos se componen fuera del historial de la nube.
- Los pliegues y las guías comparten un despliegue geométrico del modelo en reposo. La vista previa usa el mismo contexto WebGL y detiene la escena. Se guarda una hoja de 1024 × 825 en IndexedDB y se mantienen hasta 36 acciones en memoria. El almacenamiento depende del navegador y del origen. Borrar los datos del sitio elimina el dibujo.
- La visibilidad directa se estima con 5, 9 o 17 rayos sobre el disco luminoso. Los reflejos son procedurales y se dibujan juntos después de la refracción. Se elige como máximo un tramo eléctrico visible por fotograma. La iluminación difusa de tormenta por sí sola no genera reflejos directos.
- La cobertura de agua es una estimación geométrica. Con ajustes extremos se limita la aparición de gotas nuevas y la huella óptica. Se conservan los tres perfiles y la resolución adaptativa del volumen principal.

## Comprobaciones

En OpenGL ES por software compilaron y enlazaron los diez programas. En una comparación de Hora Dorada a 171 × 125 con los efectos nuevos apagados, el detector no encontró diferencias de color con TEMPEST en los tres perfiles. Se probaron ambas cámaras en aire, cavidad y vapor denso, la cara superior y el reverso, los cinco estilos y la separación temporal de las descargas.

Se comprobaron semillas, vuelo, evaporación, oclusión solar y reducción de destellos con pruebas numéricas. En Chromium integrado se verificaron distribución vertical y horizontal, trazos, historial, guardado y restauración. Se simularon eventos de recuperación WebGL y del Service Worker, incluida la lectura de recursos con el servidor apagado.

Quedan por validar en un iPhone 14 Pro Max el aspecto en movimiento, el borde inferior en modo instalado y el rendimiento sostenido. iOS controla las áreas reservadas al sistema.
