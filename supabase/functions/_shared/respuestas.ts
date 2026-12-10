import { corsHeaders } from "./cors.ts";

export function ok(datos: unknown, status = 200): Response {
  return new Response(JSON.stringify(datos), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

/** Error con forma { error, codigo }. */
export class ErrorApi extends Error {
  constructor(public status: number, public codigo: string, mensaje: string) {
    super(mensaje);
  }
}

export function error(status: number, codigo: string, mensaje: string): Response {
  return ok({ error: mensaje, codigo }, status);
}

/** Envuelve un handler: CORS, método POST y errores uniformes. */
export function manejar(fn: (req: Request) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    if (req.method !== "POST") return error(405, "ENTRADA_INVALIDA", "Método no permitido.");
    try {
      return await fn(req);
    } catch (e) {
      if (e instanceof ErrorApi) return error(e.status, e.codigo, e.message);
      console.error(e);
      return error(500, "ERROR_INTERNO", "Algo salió mal, intenta de nuevo.");
    }
  };
}
