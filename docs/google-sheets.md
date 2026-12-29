# Finanzas del panel → Google Sheets

El panel guarda las finanzas en su base de datos y, si Google Sheets está
conectado, copia todo a una hoja de cálculo de Google después de cada cambio
(hojas "Movimientos" y "Cierres"). Los botones "Google Sheets" de Finanzas
agregan además "Gastos AAAA-MM", "Ingresos AAAA-MM", "Reporte AAAA-MM" y "Corte
AAAA-MM a AAAA-MM". Cada hoja sale con formato (encabezados verdes, montos en
colones, totales) y gráficas: flujo de caja diario, ingresos vs. gastos por mes,
saldo de caja, y gastos por socio y por categoría. Los botones "Excel" bajan el
mismo archivo en .xlsx, con las gráficas incluidas (hay que tener la sesión de
Google abierta en el celular o la compu).

## Conectar (una sola vez, unos 5 minutos)

1. Crea una hoja nueva en Google Sheets, por ejemplo "Sloth Rent a Car – Finanzas".
2. Menú **Extensiones → Apps Script**. Borra lo que aparece y pega el
   contenido de `docs/google-sheets-apps-script.gs`.
3. En la línea `const SECRET = '...'` pon una clave larga (la misma irá en Vercel). Guarda.
4. **Implementar → Nueva implementación → Tipo: Aplicación web**.
   - Ejecutar como: **Yo**
   - Quién tiene acceso: **Cualquier usuario**
   Autoriza con tu cuenta de Google y copia la **URL de la aplicación web** (termina en `/exec`).
5. En Vercel (proyecto sloth-rc → Settings → Environment Variables, Production):
   - `GOOGLE_SHEETS_WEBHOOK_URL` = la URL del paso 4
   - `GOOGLE_SHEETS_SECRET` = la clave del paso 3
6. Redeploy. En Finanzas aparece "Google Sheets conectado".

La URL sola no sirve sin la clave, y la hoja sigue siendo privada de tu cuenta.

## Correos del panel

Las confirmaciones de reserva y las cotizaciones salen por este mismo script,
desde la cuenta de Google dueña de la hoja (límite de Google: unos 100
destinatarios por día en cuentas gratuitas). No hacen falta más variables. Una
sola vez, en Apps Script: elegir la función `probarCorreo`, tocar **Ejecutar** y
aceptar el permiso; llega un correo de prueba a esa cuenta. Si en Vercel están
`RESEND_API_KEY` y `EMAIL_FROM`, los correos salen por Resend.

## Si se actualiza el script

Pega la versión nueva en Apps Script, guarda y ve a **Implementar → Administrar
implementaciones → editar (lápiz) → Versión: Nueva versión → Implementar**. La URL
no cambia.
