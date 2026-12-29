# HUELLITAS

**Cada huella merece volver a casa.**  
Plataforma web para identificación y recuperación de mascotas perdidas mediante collares NFC, códigos QR, geolocalización de alta precisión y mapas interactivos.

## Desarrollo local

```bash
npm install
npm run dev
```

La aplicación queda disponible en `http://localhost:3000`.

## Compilación para producción

```bash
npm run build
npm run preview
```

Los archivos listos para publicar se generan en `dist/`, incluyendo los recursos gráficos, el manifiesto PWA y las imágenes en `dist/src/assets/`.

## Verificación de tipos y reglas

```bash
npm run lint
npx eslint firestore.rules
```

## Publicación en repositorio / hosting estático

El proyecto ya incluye configuración SPA para que las rutas directas de collares NFC (`/mascota/CODIGO`) abran correctamente:

- **Netlify / Cloudflare Pages**: `public/_redirects` ya redirige rutas al `index.html`.
- **Vercel**: `vercel.json` ya incluye las reglas de reescritura SPA sin afectar archivos estáticos.
- **GitHub Pages (subruta)**: configurá la variable `VITE_BASE_PATH=/nombre-del-repo/` antes de ejecutar `npm run build` y recordá habilitar la redirección SPA si usás rutas directas.

### Configuración de Firebase al publicar

- Verificá que `firebase-applet-config.json` esté incluido en el repositorio (contiene solo la configuración pública web de Firebase).
- En **Firebase Console → Authentication → Settings → Authorized domains**, agregá el dominio final donde publiques la página (por ejemplo, `tu-sitio.vercel.app`, `tu-sitio.netlify.app` o `usuario.github.io`) para que funcione el inicio de sesión con Google.
- Mantené desplegadas las reglas de `firestore.rules` para preservar el aislamiento privado entre propietarios.
