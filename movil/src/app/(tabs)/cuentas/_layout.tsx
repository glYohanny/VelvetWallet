/**
 * Pila de la pestaña Cuentas: las instituciones y, encima, privacidad.
 * Al ser una pila dentro de la pestaña, la barra inferior sigue visible.
 */
import { Stack } from "expo-router";

import { useColores } from "@/tema/TemaContexto";

// La lista queda siempre en la base de la pila, aunque se entre directo a una
// subpantalla desde otra pestaña (p. ej. el aviso de Inicio abre Privacidad).
export const unstable_settings = { initialRouteName: "index" };

export default function LayoutCuentas() {
  const colores = useColores();
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colores.fondo } }} />
  );
}
