# NIMBUS LAB · SPECTRA 1.1

Proyecto estático WebGL 2 para GitHub Pages, basado en la revisión `0543c16` de IzayTO/NIMBUS.

## Fondo de VOID

Abre **Atmósfera → Luz → VOID → Color → Fondo**. Elige **Negro** (predeterminado) o **Espacio**. La elección se guarda en el dispositivo cuando el navegador permite almacenamiento local.

Espacio distribuye estrellas de distintas magnitudes y tonos sobre una esfera sin horizonte, con pares y pequeñas agrupaciones. Al girar la cámara se explora el mismo cielo. Cambiar la semilla sólo cambia la formación. Al apagar el Sol puedes ver la nube en silueta contra las estrellas.

El catálogo se genera localmente una vez por contexto al activar Espacio. Se dibuja en una sola llamada, antes de componer el papel, las gotas y los destellos de lente. La marcha existente proporciona la transmitancia en un canal R8 a resolución interna o en el alfa de TEMPEST durante las descargas. Así las estrellas quedan fuera del historial temporal de la nube. El fondo Negro conserva su ruta original.

## God Rays

En **Luz**, usa el deslizador bajo el escenario de NATURAL o en **Óptica** para VOID y CHROMA. Los tres modos comparten el valor guardado. El 0 % omite los haces, el 100 % conserva la respuesta de NATURAL y el 200 % realza el contraste. El botón circular restablece el 100 %.

A contraluz, VOID y CHROMA comparan sombras vecinas del atlas solar a lo largo del trayecto hacia la nube. Esto destaca los haces que atraviesan las aberturas y elimina la envoltura que seguía el campo de densidad exterior. El halo solar se calcula por separado.

## Instalación y comprobaciones

Sube el contenido del ZIP con `index.html` en la raíz. Tras la primera carga con conexión, cierra todas las pestañas y la PWA del sitio y vuelve a abrirla para activar la caché `spectra-5.1.1`.

Se verificaron JavaScript y el enlace de 12 programas GLSL en Mesa OpenGL ES. Se comprobó numéricamente la oclusión de estrellas y su estabilidad al desplazar la cámara y cambiar la resolución. Con Espacio desactivado, las comparaciones RGB a 171 × 125 coincidieron con SPECTRA 1.1 en los siete escenarios NATURAL, VOID y CHROMA. Se probaron el panel en siete tamaños y la persistencia en Chromium. La recuperación del contexto y los eventos de caché se simularon.

Quedan pendientes la valoración visual y las pruebas de rendimiento, gestos y PWA en un iPhone físico.
