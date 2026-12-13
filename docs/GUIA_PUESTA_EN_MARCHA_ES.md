# Guía para ponerlo en marcha (en español, solo para ti)

El código ya está hecho y probado. Te falta lo que solo puedes hacer tú: crear tus cuentas, subir el repositorio, crear la base de datos y desplegar. Calcula unos 30–45 minutos.

## 0. Requisitos
- Node.js 20 o superior (`node -v`) y Git (`git --version`).
- Tres cuentas gratuitas creadas con "Sign in with GitHub": **GitHub**, **Vercel** y **Supabase**.

## 1. Pon tu nombre en el historial de commits
Descomprime el zip y abre una terminal dentro de la carpeta `cadence-crm`:
```bash
git config user.name "Tu Nombre"
git config user.email "tu-email-de-github@ejemplo.com"
git rebase -r --root --exec "git commit --amend --no-edit --reset-author"
```
El historial muestra la construcción paso a paso: datos → normalización → modelo → resolución → pantallas → documentación. Sigue haciendo commits pequeños con cada cambio que hagas tú.

## 2. Sube el código a GitHub
Crea en github.com un repositorio **público** y vacío llamado `cadence-crm`, sin README. Después:
```bash
git remote add origin https://github.com/TU-USUARIO/cadence-crm.git
git branch -M main
git push -u origin main
```

## 3. Crea la base de datos en Supabase
1. Crea un proyecto nuevo. Región: **Paris (eu-west-3)** o Frankfurt. **Guarda la contraseña de la base de datos.**
2. Pulsa el botón **Connect** (arriba) y copia la cadena de conexión **Transaction pooler** (puerto 6543). Sustituye `[YOUR-PASSWORD]` por tu contraseña.
3. En tu carpeta:
```bash
npm install
cp .env.example .env.local     # y pega tu cadena en DATABASE_URL
npm run db:all
```
Esto crea las tablas, carga los 3 CSV, resuelve las identidades y guarda los 6 segmentos. Al terminar debe decir **`"live_contacts": 540`**. Si lo ejecutas otra vez no duplica nada: así se demuestra la idempotencia.
4. Prueba en local: `npm run dev` y abre http://localhost:3000.

> Nunca subas `.env.local` a GitHub (ya está en `.gitignore`). Antes de entregar, revisa que `git log -p | grep -i password` no muestre nada.

## 4. Despliega en Vercel
1. Ve a vercel.com → **Add New Project** → importa `cadence-crm`.
2. Antes de pulsar Deploy, abre **Environment Variables** y añade `DATABASE_URL` con la misma cadena que pusiste en `.env.local`.
3. Pulsa Deploy. Si añades la variable después, tienes que hacer **Redeploy**: sin redeploy no se aplica.
4. Abre la URL `.vercel.app` en el móvil, en una ventana privada, y recorre las 5 pantallas.
5. Pon esa URL al principio del `README.md` (sustituye `YOUR-PROJECT`), haz commit y push.

## 5. Antes de entregar
- **AI log** (`docs/ai-log.md`): es un borrador. Reescríbelo con tus palabras y declara claramente que usaste Claude y para qué. La regla del curso permite cualquier cantidad de IA si lo declaras, pero no permite entregar algo que no sepas explicar.
- **Vídeo** (`docs/video-script.md`): ensáyalo. Tienes que explicar la regla de identidad **de memoria y con el código cerrado**. Abajo tienes el resumen en español.
- Opcional, para demostrar que entiendes el proyecto: en la pantalla *Identity rule*, revisa tú unos cuantos pares de la cola (merge / keep separate) y deshaz uno de los merges marcados de familias (#79 o #330). Luego cuéntalo en el vídeo.

## La regla de identidad, en español, para que la entiendas
- El CRM **crea su propio número** (`contact_id`) para cada persona. El email y el teléfono **no** son la clave primaria: la gente los cambia, los comparte (el móvil de la familia) y tiene varios. Además, el taller ni siquiera pide email.
1. **Mismo email** (sin espacios y en minúsculas) → misma persona.
2. **Sin email, mismo teléfono** (normalizado a +34…) que una sola persona → misma persona.
3. **Mismo teléfono y emails distintos** → se fusionan, pero queda **marcado** y se puede **deshacer**, porque puede ser una familia. Pasó 2 veces.
4. **Mismo nombre + primer apellido + código postal**, sin nada más en común → **nunca se fusiona solo**: va a una cola de revisión humana. Comprobado con la clave de respuestas, acertaba 34 de 43 veces; las otras 9 son personas distintas con el mismo nombre.
5. **Sin email ni teléfono** → se queda como contacto propio y se cuenta (24).
- Cada decisión se guarda en `contact_source_link` con el paso que la tomó. Así siempre puedes responder "¿por qué crees que son la misma persona?".
- Cuando dos contactos se fusionan, el número perdedor sigue existiendo y apunta al ganador (`merged_into`). Si alguien abre el número antiguo, llega al contacto correcto.
- Debilidad conocida, que es bueno contar: un familiar que deja el email en blanco se une por teléfono en el paso 2 sin marca. Es el error que encontramos comparando con la clave de respuestas.

## Si algo falla
| Síntoma | Causa habitual |
|---|---|
| En local funciona y en Vercel da error 500 o página vacía | Falta `DATABASE_URL` en Vercel, o se añadió sin hacer redeploy |
| `npm run db:all` da timeout o error de conexión | Estás usando la cadena "Direct connection". Usa la de **Transaction pooler** (6543) |
| `password authentication failed` | La contraseña de la cadena no es la de la base de datos, o lleva caracteres especiales sin codificar (cámbiala por una solo con letras y números) |
| Supabase avisa "RLS enabled, no policies" | Es intencionado: la API pública no puede leer nada. La app entra por el servidor |
