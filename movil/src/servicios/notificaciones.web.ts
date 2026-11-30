/**
 * Notificaciones en el navegador (versión web de servicios/notificaciones.ts).
 *
 * expo-notifications no muestra notificaciones locales en la web, así que
 * aquí se usa la API Notification del propio navegador. Sirve para probar el
 * flujo en el PC; en el teléfono se usa la versión nativa.
 */

function disponible(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

/** Pide permiso si hace falta. Devuelve si se puede avisar. */
export async function prepararNotificaciones(): Promise<boolean> {
  if (!disponible()) return false;
  if (Notification.permission === "granted") return true;
  if (Notification.permission === "denied") return false;
  return (await Notification.requestPermission()) === "granted";
}

/** Muestra la notificación ahora mismo. */
export async function avisar(titulo: string, cuerpo: string): Promise<void> {
  if (!disponible() || Notification.permission !== "granted") return;
  new Notification(titulo, { body: cuerpo, icon: "/favicon.ico", tag: `velvet-${Date.now()}` });
}
