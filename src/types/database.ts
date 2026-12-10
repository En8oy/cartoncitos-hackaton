
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "clientes": {
                  Row: {
                    "acepta_whatsapp": boolean,"acepta_whatsapp_at": string | null,"activo": boolean,"confirmado_cliente_at": string | null,"created_at": string,"frecuencia_pago": string,"id": string,"nivel_id": string,"nombre": string,"proxima_fecha_pago": string,"telefono": string,"telefono_verificado_at": string | null,"tienda_id": string,"token_publico": string,"wallet_object_id": string | null,"whatsapp_retirado_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "acepta_whatsapp"?: boolean,"acepta_whatsapp_at"?: string | null,"activo"?: boolean,"confirmado_cliente_at"?: string | null,"created_at"?: string,"frecuencia_pago"?: string,"id"?: string,"nivel_id": string,"nombre": string,"proxima_fecha_pago": string,"telefono": string,"telefono_verificado_at"?: string | null,"tienda_id": string,"token_publico"?: string,"wallet_object_id"?: string | null,"whatsapp_retirado_at"?: string | null
                  }
                  Update: {
                    "acepta_whatsapp"?: boolean,"acepta_whatsapp_at"?: string | null,"activo"?: boolean,"confirmado_cliente_at"?: string | null,"created_at"?: string,"frecuencia_pago"?: string,"id"?: string,"nivel_id"?: string,"nombre"?: string,"proxima_fecha_pago"?: string,"telefono"?: string,"telefono_verificado_at"?: string | null,"tienda_id"?: string,"token_publico"?: string,"wallet_object_id"?: string | null,"whatsapp_retirado_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "clientes_nivel_id_fkey"
      columns: ["nivel_id"]
isOneToOne: false
      referencedRelation: "niveles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "clientes_nivel_id_fkey"
      columns: ["nivel_id"]
isOneToOne: false
      referencedRelation: "saldos_clientes"
      referencedColumns: ["nivel_id"]
    },{
      foreignKeyName: "clientes_tienda_id_fkey"
      columns: ["tienda_id"]
isOneToOne: false
      referencedRelation: "tiendas"
      referencedColumns: ["id"]
    }
                  ]
                },"cobros": {
                  Row: {
                    "cliente_id": string,"created_at": string,"estado": string,"expira_at": string | null,"folio": number,"id": string,"link": string | null,"monto_centavos": number,"monto_pagado_centavos": number | null,"origen": string,"pagado_at": string | null,"pey_id": string | null,"qr_contenido": string | null,"qr_imagen_url": string | null,"tienda_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cliente_id": string,"created_at"?: string,"estado"?: string,"expira_at"?: string | null,"folio"?: number,"id"?: string,"link"?: string | null,"monto_centavos": number,"monto_pagado_centavos"?: number | null,"origen": string,"pagado_at"?: string | null,"pey_id"?: string | null,"qr_contenido"?: string | null,"qr_imagen_url"?: string | null,"tienda_id": string
                  }
                  Update: {
                    "cliente_id"?: string,"created_at"?: string,"estado"?: string,"expira_at"?: string | null,"folio"?: number,"id"?: string,"link"?: string | null,"monto_centavos"?: number,"monto_pagado_centavos"?: number | null,"origen"?: string,"pagado_at"?: string | null,"pey_id"?: string | null,"qr_contenido"?: string | null,"qr_imagen_url"?: string | null,"tienda_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "cobros_cliente_id_fkey"
      columns: ["cliente_id"]
isOneToOne: false
      referencedRelation: "clientes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cobros_cliente_id_fkey"
      columns: ["cliente_id"]
isOneToOne: false
      referencedRelation: "saldos_clientes"
      referencedColumns: ["cliente_id"]
    },{
      foreignKeyName: "cobros_tienda_id_fkey"
      columns: ["tienda_id"]
isOneToOne: false
      referencedRelation: "tiendas"
      referencedColumns: ["id"]
    }
                  ]
                },"directorio_tiendas": {
                  Row: {
                    "actualizado_at": string,"clase_actividad": string | null,"clase_id": string | null,"clee": string | null,"colonia": string | null,"correo": string | null,"cp": string | null,"denue_id": string,"direccion": string | null,"entidad": string | null,"estrato": string | null,"fecha_alta_denue": string | null,"fuente": string,"id": string,"importado_at": string,"lat": number,"lng": number,"municipio": string | null,"nombre": string,"razon_social": string | null,"region": string,"sitio": string | null,"telefono": string | null,"tienda_id": string | null,"ubicacion": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_at"?: string,"clase_actividad"?: string | null,"clase_id"?: string | null,"clee"?: string | null,"colonia"?: string | null,"correo"?: string | null,"cp"?: string | null,"denue_id": string,"direccion"?: string | null,"entidad"?: string | null,"estrato"?: string | null,"fecha_alta_denue"?: string | null,"fuente"?: string,"id"?: string,"importado_at"?: string,"lat": number,"lng": number,"municipio"?: string | null,"nombre": string,"razon_social"?: string | null,"region": string,"sitio"?: string | null,"telefono"?: string | null,"tienda_id"?: string | null,"ubicacion"?: string | null
                  }
                  Update: {
                    "actualizado_at"?: string,"clase_actividad"?: string | null,"clase_id"?: string | null,"clee"?: string | null,"colonia"?: string | null,"correo"?: string | null,"cp"?: string | null,"denue_id"?: string,"direccion"?: string | null,"entidad"?: string | null,"estrato"?: string | null,"fecha_alta_denue"?: string | null,"fuente"?: string,"id"?: string,"importado_at"?: string,"lat"?: number,"lng"?: number,"municipio"?: string | null,"nombre"?: string,"razon_social"?: string | null,"region"?: string,"sitio"?: string | null,"telefono"?: string | null,"tienda_id"?: string | null,"ubicacion"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "directorio_tiendas_tienda_id_fkey"
      columns: ["tienda_id"]
isOneToOne: false
      referencedRelation: "tiendas"
      referencedColumns: ["id"]
    }
                  ]
                },"eventos_pey": {
                  Row: {
                    "id": string,"payload": NonNullable<Json>,"pey_id": string | null,"procesado": boolean,"recibido_at": string,"tipo": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"payload": NonNullable<Json>,"pey_id"?: string | null,"procesado"?: boolean,"recibido_at"?: string,"tipo"?: string | null
                  }
                  Update: {
                    "id"?: string,"payload"?: NonNullable<Json>,"pey_id"?: string | null,"procesado"?: boolean,"recibido_at"?: string,"tipo"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"latidos": {
                  Row: {
                    "creado_at": string,"id": number,"origen": string
                  }
                  ComputedFields: never
                  Insert: {
                    "creado_at"?: string,"id"?: never,"origen"?: string
                  }
                  Update: {
                    "creado_at"?: string,"id"?: never,"origen"?: string
                  }
                  Relationships: [
                    
                  ]
                },"movimientos": {
                  Row: {
                    "cliente_id": string,"cobro_id": string | null,"created_at": string,"id": string,"monto_centavos": number,"nota": string | null,"nota_visible": boolean,"pey_transaccion_id": string | null,"tipo": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cliente_id": string,"cobro_id"?: string | null,"created_at"?: string,"id"?: string,"monto_centavos": number,"nota"?: string | null,"nota_visible"?: boolean,"pey_transaccion_id"?: string | null,"tipo": string
                  }
                  Update: {
                    "cliente_id"?: string,"cobro_id"?: string | null,"created_at"?: string,"id"?: string,"monto_centavos"?: number,"nota"?: string | null,"nota_visible"?: boolean,"pey_transaccion_id"?: string | null,"tipo"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "movimientos_cliente_id_fkey"
      columns: ["cliente_id"]
isOneToOne: false
      referencedRelation: "clientes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "movimientos_cliente_id_fkey"
      columns: ["cliente_id"]
isOneToOne: false
      referencedRelation: "saldos_clientes"
      referencedColumns: ["cliente_id"]
    },{
      foreignKeyName: "movimientos_cobro_id_fkey"
      columns: ["cobro_id"]
isOneToOne: false
      referencedRelation: "cobros"
      referencedColumns: ["id"]
    }
                  ]
                },"niveles": {
                  Row: {
                    "id": string,"limite_centavos": number,"nombre": string,"orden": number,"tienda_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"limite_centavos": number,"nombre": string,"orden": number,"tienda_id": string
                  }
                  Update: {
                    "id"?: string,"limite_centavos"?: number,"nombre"?: string,"orden"?: number,"tienda_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "niveles_tienda_id_fkey"
      columns: ["tienda_id"]
isOneToOne: false
      referencedRelation: "tiendas"
      referencedColumns: ["id"]
    }
                  ]
                },"periodos": {
                  Row: {
                    "cliente_id": string,"created_at": string,"fecha_limite": string,"id": string,"inicio": string,"monto_esperado_centavos": number,"pagado_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cliente_id": string,"created_at"?: string,"fecha_limite": string,"id"?: string,"inicio": string,"monto_esperado_centavos"?: number,"pagado_at"?: string | null
                  }
                  Update: {
                    "cliente_id"?: string,"created_at"?: string,"fecha_limite"?: string,"id"?: string,"inicio"?: string,"monto_esperado_centavos"?: number,"pagado_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "periodos_cliente_id_fkey"
      columns: ["cliente_id"]
isOneToOne: false
      referencedRelation: "clientes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "periodos_cliente_id_fkey"
      columns: ["cliente_id"]
isOneToOne: false
      referencedRelation: "saldos_clientes"
      referencedColumns: ["cliente_id"]
    }
                  ]
                },"recibos": {
                  Row: {
                    "actualizado_at": string,"canal": string,"cliente_id": string,"created_at": string,"error": string | null,"estado": string,"id": string,"monto_centavos": number,"movimiento_id": string,"proveedor_id": string | null,"saldo_centavos": number,"telefono": string,"tienda_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_at"?: string,"canal"?: string,"cliente_id": string,"created_at"?: string,"error"?: string | null,"estado"?: string,"id"?: string,"monto_centavos": number,"movimiento_id": string,"proveedor_id"?: string | null,"saldo_centavos": number,"telefono": string,"tienda_id": string
                  }
                  Update: {
                    "actualizado_at"?: string,"canal"?: string,"cliente_id"?: string,"created_at"?: string,"error"?: string | null,"estado"?: string,"id"?: string,"monto_centavos"?: number,"movimiento_id"?: string,"proveedor_id"?: string | null,"saldo_centavos"?: number,"telefono"?: string,"tienda_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recibos_cliente_id_fkey"
      columns: ["cliente_id"]
isOneToOne: false
      referencedRelation: "clientes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recibos_cliente_id_fkey"
      columns: ["cliente_id"]
isOneToOne: false
      referencedRelation: "saldos_clientes"
      referencedColumns: ["cliente_id"]
    },{
      foreignKeyName: "recibos_movimiento_id_fkey"
      columns: ["movimiento_id"]
isOneToOne: true
      referencedRelation: "movimientos"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recibos_tienda_id_fkey"
      columns: ["tienda_id"]
isOneToOne: false
      referencedRelation: "tiendas"
      referencedColumns: ["id"]
    }
                  ]
                },"recordatorios": {
                  Row: {
                    "actualizado_at": string,"canal": string,"cliente_id": string,"cobro_id": string | null,"created_at": string,"error": string | null,"estado": string,"fecha": string,"id": string,"monto_cobro_centavos": number | null,"proveedor_id": string | null,"saldo_centavos": number,"telefono": string,"tienda_id": string,"tipo": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_at"?: string,"canal"?: string,"cliente_id": string,"cobro_id"?: string | null,"created_at"?: string,"error"?: string | null,"estado"?: string,"fecha": string,"id"?: string,"monto_cobro_centavos"?: number | null,"proveedor_id"?: string | null,"saldo_centavos": number,"telefono": string,"tienda_id": string,"tipo": string
                  }
                  Update: {
                    "actualizado_at"?: string,"canal"?: string,"cliente_id"?: string,"cobro_id"?: string | null,"created_at"?: string,"error"?: string | null,"estado"?: string,"fecha"?: string,"id"?: string,"monto_cobro_centavos"?: number | null,"proveedor_id"?: string | null,"saldo_centavos"?: number,"telefono"?: string,"tienda_id"?: string,"tipo"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recordatorios_cliente_id_fkey"
      columns: ["cliente_id"]
isOneToOne: false
      referencedRelation: "clientes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recordatorios_cliente_id_fkey"
      columns: ["cliente_id"]
isOneToOne: false
      referencedRelation: "saldos_clientes"
      referencedColumns: ["cliente_id"]
    },{
      foreignKeyName: "recordatorios_cobro_id_fkey"
      columns: ["cobro_id"]
isOneToOne: false
      referencedRelation: "cobros"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recordatorios_tienda_id_fkey"
      columns: ["tienda_id"]
isOneToOne: false
      referencedRelation: "tiendas"
      referencedColumns: ["id"]
    }
                  ]
                },"tiendas": {
                  Row: {
                    "cobro_automatico": boolean,"created_at": string,"direccion": string | null,"es_demo": boolean,"id": string,"lat": number | null,"lng": number | null,"mostrar_en_mapa": boolean,"nombre": string,"origen": string,"place_id": string | null,"telefono": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cobro_automatico"?: boolean,"created_at"?: string,"direccion"?: string | null,"es_demo"?: boolean,"id"?: string,"lat"?: number | null,"lng"?: number | null,"mostrar_en_mapa"?: boolean,"nombre": string,"origen"?: string,"place_id"?: string | null,"telefono"?: string | null,"user_id": string
                  }
                  Update: {
                    "cobro_automatico"?: boolean,"created_at"?: string,"direccion"?: string | null,"es_demo"?: boolean,"id"?: string,"lat"?: number | null,"lng"?: number | null,"mostrar_en_mapa"?: boolean,"nombre"?: string,"origen"?: string,"place_id"?: string | null,"telefono"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"tiendas_google": {
                  Row: {
                    "encontrada_at": string,"place_id": string,"reclamada_at": string | null,"region": string,"tienda_id": string | null,"vista_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "encontrada_at"?: string,"place_id": string,"reclamada_at"?: string | null,"region": string,"tienda_id"?: string | null,"vista_at"?: string
                  }
                  Update: {
                    "encontrada_at"?: string,"place_id"?: string,"reclamada_at"?: string | null,"region"?: string,"tienda_id"?: string | null,"vista_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tiendas_google_tienda_id_fkey"
      columns: ["tienda_id"]
isOneToOne: true
      referencedRelation: "tiendas"
      referencedColumns: ["id"]
    }
                  ]
                },"verificaciones_telefono": {
                  Row: {
                    "canal": string,"cliente_id": string,"codigo_hash": string,"created_at": string,"expira_at": string,"id": string,"intentos": number,"proveedor_id": string | null,"telefono": string,"usado_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "canal"?: string,"cliente_id": string,"codigo_hash": string,"created_at"?: string,"expira_at": string,"id"?: string,"intentos"?: number,"proveedor_id"?: string | null,"telefono": string,"usado_at"?: string | null
                  }
                  Update: {
                    "canal"?: string,"cliente_id"?: string,"codigo_hash"?: string,"created_at"?: string,"expira_at"?: string,"id"?: string,"intentos"?: number,"proveedor_id"?: string | null,"telefono"?: string,"usado_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "verificaciones_telefono_cliente_id_fkey"
      columns: ["cliente_id"]
isOneToOne: false
      referencedRelation: "clientes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "verificaciones_telefono_cliente_id_fkey"
      columns: ["cliente_id"]
isOneToOne: false
      referencedRelation: "saldos_clientes"
      referencedColumns: ["cliente_id"]
    }
                  ]
                }
          }
          Views: {
            "saldos_clientes": {
                  Row: {
                    "cliente_confirmo": boolean | null,"cliente_id": string,"dias_atraso": number | null,"disponible_centavos": number | null,"frecuencia_pago": string,"limite_centavos": number,"nivel_id": string,"nivel_nombre": string,"nivel_orden": number,"nombre": string,"proxima_fecha_pago": string,"saldo_centavos": number | null,"sugerir_subir_nivel": boolean | null,"telefono": string,"tienda_id": string,"toca_hoy": boolean | null,"token_publico": string,"ultimo_movimiento_at": string | null,"vencido": boolean | null,"whatsapp_permitido": boolean | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "clientes_tienda_id_fkey"
      columns: ["tienda_id"]
isOneToOne: false
      referencedRelation: "tiendas"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "baja_recordatorios_por_telefono":
{ Args: { "p_telefono": string }; Returns: number
                           },
"candidatos_recordatorio":
{ Args: { "p_tienda"?: string }; Returns: {
              "cliente_id": string,"cobro_automatico": boolean,"dias_atraso": number,"es_demo": boolean,"fecha": string,"monto_cobro_centavos": number,"nombre": string,"saldo_centavos": number,"telefono": string,"tienda_id": string,"tienda_nombre": string,"tipo": string,"token_publico": string
            }[]
                           },
"cartoncito_publico":
{ Args: { "p_token": string }; Returns: Json
                           },
"configurar_demo":
{ Args: { "p_password": string }; Returns: undefined
                           },
"configurar_recordatorios":
{ Args: { "p_secreto": string,"p_url": string }; Returns: undefined
                           },
"demo_cliente":
{ Args: { "p_frecuencia"?: string,"p_nombre": string,"p_orden": number,"p_telefono": string,"p_tienda": string }; Returns: string
                           },
"demo_mov":
{ Args: { "p_cliente": string,"p_dias": number,"p_monto": number,"p_nota"?: string,"p_tipo": string,"p_visible"?: boolean }; Returns: undefined
                           },
"demo_password":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"demo_periodo":
{ Args: { "p_cliente": string,"p_inicio": number,"p_limite": number,"p_monto": number,"p_pagado"?: number }; Returns: undefined
                           },
"directorio_ficha":
{ Args: { "p_id": string }; Returns: Json
                           },
"disparar_recordatorios":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"google_reclamadas":
{ Args: { "p_ids": (string)[] }; Returns: string[]
                           },
"guardar_frecuencia":
{ Args: { "p_frecuencia": string,"p_token": string }; Returns: Json
                           },
"hoy_mx":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"latido":
{ Args: { "p_origen"?: string }; Returns: Json
                           },
"mapa_puntos":
{ Args: { "p_limite"?: number,"p_max_lat": number,"p_max_lng": number,"p_min_lat": number,"p_min_lng": number }; Returns: {
              "direccion": string,"id": string,"lat": number,"lng": number,"nombre": string,"tipo": string
            }[]
                           },
"mapa_resumen":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"monto_vencido":
{ Args: { "p_cliente_id": string }; Returns: number
                           },
"nuevo_token":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"periodo_intervalo":
{ Args: { "p_frecuencia": string }; Returns: string
                           },
"procesar_dia_de_pago":
{ Args: { "p_tienda_id"?: string }; Returns: number
                           },
"recalcular_periodos":
{ Args: { "p_cliente_id": string }; Returns: undefined
                           },
"reclamar_google":
{ Args: { "p_place_id": string,"p_region"?: string }; Returns: undefined
                           },
"recordatorios_diarios":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"regenerar_token":
{ Args: { "p_cliente_id": string }; Returns: string
                           },
"registrar_pago":
{ Args: { "p_monto_pagado": number,"p_payload": Json,"p_pey_id": string,"p_transaccion"?: string }; Returns: Json
                           },
"reset_demo":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"reset_demo_interno":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"saldo_cliente":
{ Args: { "p_cliente_id": string }; Returns: number
                           },
"sembrar_niveles":
{ Args: { "p_tienda_id": string }; Returns: undefined
                           },
"siguiente_fecha":
{ Args: { "p_fecha": string,"p_frecuencia": string }; Returns: string
                           },
"siguiente_folio":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"simular_dia_de_pago":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"vincular_directorio":
{ Args: { "p_id": string }; Returns: undefined
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
