import { ErrorApi } from "./respuestas.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^[A-Za-z0-9_-]{16,64}$/;

export async function leerJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const cuerpo = await req.json();
    if (cuerpo && typeof cuerpo === "object" && !Array.isArray(cuerpo)) {
      return cuerpo as Record<string, unknown>;
    }
  } catch {
    // cae al error
  }
  throw new ErrorApi(400, "ENTRADA_INVALIDA", "La solicitud no es válida.");
}

export function esUuid(v: unknown): v is string {
  return typeof v === "string" && UUID.test(v);
}

export function esToken(v: unknown): v is string {
  return typeof v === "string" && TOKEN.test(v);
}

export function exigirUuid(v: unknown, campo: string): string {
  if (!esUuid(v)) throw new ErrorApi(400, "ENTRADA_INVALIDA", `Falta ${campo} o no es válido.`);
  return v;
}

export function exigirEntero(v: unknown, campo: string): number {
  if (typeof v !== "number" || !Number.isInteger(v)) {
    throw new ErrorApi(400, "ENTRADA_INVALIDA", `Falta ${campo} o no es un número entero.`);
  }
  return v;
}

export function pesos(centavos: number): string {
  return "$" + (centavos / 100).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
