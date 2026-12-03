/**
 * Pila de la pestaña Gastos: la lista y, encima, el detalle de un movimiento.
 * Al ser una pila dentro de la pestaña, la barra inferior se mantiene visible
 * y Gastos sigue marcada como activa mientras se ve el detalle.
 */
import { Stack } from "expo-router";

import { useColores } from "@/tema/TemaContexto";

// La lista queda siempre en la base de la pila, aunque se entre directo a una
// subpantalla desde otra pestaña (p. ej. una categoría desde el Inicio).
export const unstable_settings = { initialRouteName: "index" };

export default function LayoutGastos() {
  const colores = useColores();
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colores.fondo } }} />
  );
}
