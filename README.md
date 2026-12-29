# NIMBUS LAB · V1

Un cúmulo 3D procedural con iluminación de hora dorada. Requiere WebGL 2. Sin dependencias, compilación ni solicitudes a terceros.

## Publicar en GitHub Pages

1. Descomprime el ZIP. Sube juntos los archivos a la raíz del repositorio. `index.html` debe quedar junto a los módulos y los iconos.
2. En **Settings → Pages** selecciona **Deploy from a branch**, la rama donde subiste los archivos y **/(root)**. Guarda.
3. Abre la dirección HTTPS de Pages en Safari. En el botón del pulso comprueba que **Uso sin conexión** diga **Listo**.
4. En iPhone elige **Compartir → Agregar a pantalla de inicio**. Abre el icono una vez con conexión y vuelve a comprobar **Listo** antes de probar el modo avión. Si borras los datos del sitio o el sistema libera el almacenamiento, vuelve a abrirlo con conexión.

Para probar en una computadora, desde esta carpeta ejecuta `python3 -m http.server 8000 --bind 127.0.0.1` y abre [localhost](http://127.0.0.1:8000/). El proyecto usa módulos y un Worker. Abrir el HTML con doble clic desde Archivos no inicia el motor.

## Controles

- **Orbit** gira con un dedo o el ratón. Acerca con dos dedos o con la rueda.
- **Sun** mueve el Sol al arrastrar. Para pasar a luz frontal sigue arrastrando hacia un lado en varias pasadas.
- **Fly** recorre la nube en una trayectoria guiada. Arrastra para dirigir la cámara.
- **Pausa** detiene el viento y el vuelo. Puedes seguir cambiando el punto de vista y el Sol. El dibujo se suspende después de estabilizar la imagen.
- **Flecha circular** devuelve la escena a la vista inicial y conserva el perfil. **Esquinas** oculta los controles. Toca una vez para recuperarlos.
- **Pulso** muestra FPS, intervalo medio entre fotogramas, resolución del volumen, máximo de muestras por rayo y perfil. El valor en ms incluye la espera entre dibujos.
- En teclado usa **H** para ocultar o mostrar, **Esc** para mostrar, **R** para restablecer y **Espacio** para pausar cuando el foco esté fuera de los botones.

## Calidad y motor

| Perfil | Muestras máximas por rayo | Muestras de aire | Prioridad |
| --- | ---: | ---: | --- |
| Performance | 84 | 10 | Fluidez, objetivo de 60 FPS |
| Balanced | 124 | 18 | Perfil inicial, objetivo de 30 FPS o más |
| Cinematic | 208 | 32 | Detalle, con mayor coste gráfico |

Son objetivos de diseño. Para comparar perfiles en el teléfono, mantén el mismo encuadre y deja que se estabilice la resolución. La velocidad depende del dispositivo, del ángulo y de la temperatura.

- `volume.js` genera en un Worker el campo de densidad y oclusión de 224 × 144 × 128, más una tesela de ruido tridimensional. La semilla es fija.
- `shaders.js` contiene el GLSL ES 3.00. Integra la absorción y dispersión de la luz con marcha de rayos, sombras volumétricas, dispersión múltiple aproximada y luz en el aire. Las irregularidades de pequeña escala evolucionan con el viento.
- `renderer.js` reutiliza el volumen de sombras cuando la dirección solar es estable. Mientras arrastras el Sol usa una rejilla más ligera. El historial temporal, el brillo difuso y la curva de color completan la imagen.
- `camera.js` gestiona la trayectoria y los gestos. `app.js` administra los perfiles, la resolución adaptativa, la pausa y la restauración del contexto. La interfaz está en `index.html` y `style.css`.
- `manifest.webmanifest`, los dos iconos y `sw.js` permiten instalar y almacenar el proyecto. Cuando publiques cambios incrementa `VERSION` en `sw.js`, actualiza su lista si cambian los archivos y cierra las pestañas anteriores para activar la nueva versión.

Inspiración visual en las dos capturas de Cloud Lab de Lovis Odin. El volumen se genera localmente a partir de código propio.
