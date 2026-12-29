# NIMBUS LAB · AERIS

Exploración de nubes volumétricas en WebGL 2. Los módulos, el generador de densidad y el sonido funcionan localmente. No hay servicios remotos ni un paso de compilación.

## Primer vuelo

1. Toca **Cúmulo** en la barra inferior y elige **Cloud Ocean**. Desde la escena inicial se propone Cumulus congestus con semilla **1854** y luz de **Atardecer**.
2. Activa **Sonido** si quieres escuchar el aire. Pulsa **Explorar** y espera a que aparezca la formación.
3. Elige **Paper** y deja avanzar el avión unos segundos. Arrastra hacia arriba para levantar el morro, hacia abajo para acelerar en descenso y a los lados para virar. Suelta para recuperar el planeo. El botón del ojo alterna **1ª** y **3ª** persona.
4. Prueba el botón de ocultar para ver toda la escena. Un toque breve recupera la interfaz. La flecha circular reinicia la trayectoria. **Original V1** en el panel de atmósfera recupera la nube, la luz y la vista originales.

## Explorar

- **Orbit** gira con un dedo. Con dos, desplaza y pellizca a la vez. La cámara conserva el punto situado entre los dedos. En escritorio, usa la rueda para acercar y el botón derecho o Mayús con arrastre para desplazar.
- **Sun** mueve el Sol o la Luna. **Fly** conserva la órbita guiada con dirección por arrastre. **Paper** también acepta ratón, WASD o flechas. C cambia la cámara, H oculta los controles y R restablece la escena.
- El icono del atardecer abre la atmósfera. Elige familia, semilla entera de 0 a 4294967295 o dado y pulsa **Explorar**. La formación inicial es determinista. Las gotas, las descargas y el ruido sonoro varían durante cada recorrido.
- **Genesis** modifica la misma nube a lo largo de un ciclo de 82 segundos a 1×. El ajuste de velocidad controla su evolución. **Thunderhead** prepara un cumulonimbo con turbulencia y truenos. Los relámpagos son opcionales y empiezan apagados.
- Con la óptica activa, busca el halo en cirros, coronas al mirar la fuente a través de vapor fino, una gloria desde arriba en dirección antisolar o un arcoíris de espaldas al Sol bajo con tiempo de tormenta.
- En vuelo, abrir la atmósfera detiene temporalmente el avión. El audio se habilita mediante una acción del usuario. En la barra inferior, las capas cambian de perfil y el pulso muestra el diagnóstico.

## Abrir y publicar

Para probar en escritorio, descomprime el ZIP, abre una terminal en la carpeta que contiene `index.html` y ejecuta `python3 -m http.server 8000`. Visita `http://localhost:8000/`. Abrir el HTML mediante `file://` impide cargar correctamente los módulos.

En GitHub Pages, sube **todo el contenido del ZIP** al directorio publicado, con `index.html` en la raíz. Mantén los nombres y las rutas relativas. No hace falta subir la vista previa. En Safari, abre la URL HTTPS con conexión, comprueba **Uso sin conexión · Listo** en el diagnóstico y utiliza Compartir → Agregar a inicio. Abre también la instalación con conexión la primera vez.

Si aparece V1 después de actualizar, deja terminar la instalación, cierra todas las pestañas y ventanas de Nimbus, incluida la PWA, y vuelve a abrir. La caché se reemplaza por versión al activar el nuevo Service Worker. Incrementa `VERSION` en `sw.js` en cada publicación y añade cualquier archivo nuevo a `assets`.

## Alcance técnico

Se conserva el volumen y el atlas de autosombra de V1. Un Worker calcula la nueva densidad antes de reemplazar el campo en la GPU. Cloud Ocean añade una capa regional continua con detalle decreciente y compone el cúmulo principal a su profundidad óptica media. Puede haber suavidad o grano en regiones lejanas y bordes durante el movimiento.

El vuelo usa pasos de 1/120 s, sustentación y resistencia aproximadas, asistencia de planeo y resortes por ala. La humedad consulta el campo 3D con filtrado trilineal y omite el detalle más fino del shader. Las gotas refractan una sola imagen de la escena. La cobertura del diagnóstico es una estimación geométrica. Los fenómenos ópticos y Genesis son aproximaciones visuales.

Balanced apunta a 30–60 FPS, Performance a 60 y Cinematic prioriza la imagen. La adaptación reduce efectos secundarios antes de bajar la resolución interna. El diagnóstico indica cadencia y tiempo entre fotogramas, no tiempo exclusivo de GPU. No hay mediciones de AERIS en un iPhone físico.
