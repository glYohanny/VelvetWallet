/**
 * Notificaciones locales en el teléfono (Android / iOS).
 *
 * Son LOCALES: las arma y las muestra el propio teléfono cuando la app, al
 * sincronizar sola, trae movimientos nuevos. No hay Firebase ni servidor de
 * notificaciones de por medio, así que ningún dato sale a un tercero.
 *
 * Límite declarado: funcionan mientras la app está abierta o recién pasada a
 * segundo plano. Con la app cerrada del todo no hay quién sincronice; para
 * eso haría falta push real (Firebase / APNs), que quedó fuera de alcance.
 *
 * En la web se usa servicios/notificaciones.web.ts (la API del navegador).
 */
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

/** Canal de Android: con importancia alta la notificación aparece arriba. */
const CANAL = "movimientos";

let preparado = false;

/**
 * Deja todo listo y pide permiso si hace falta. Devuelve si se puede avisar.
 * Se puede llamar varias veces: la configuración se hace una sola.
 */
export async function prepararNotificaciones(): Promise<boolean> {
  if (!preparado) {
    // Sin esto, con la app abierta la notificación llega pero no se muestra.
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync(CANAL, {
        name: "Movimientos nuevos",
        description: "Avisa cuando llega un gasto o un abono nuevo desde tu banco.",
        importance: Notifications.AndroidImportance.HIGH,
      });
    }
    preparado = true;
  }

  const actual = await Notifications.getPermissionsAsync();
  if (actual.granted) return true;
  if (!actual.canAskAgain) return false;
  const pedido = await Notifications.requestPermissionsAsync();
  return pedido.granted;
}

/** Muestra la notificación ahora mismo. */
export async function avisar(titulo: string, cuerpo: string): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    content: { title: titulo, body: cuerpo },
    trigger: Platform.OS === "android" ? { channelId: CANAL } : null,
  });
}
