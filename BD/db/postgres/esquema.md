# Velvet Wallet — Diagrama del esquema PostgreSQL

Generado a partir de [init/01_schema.sql](init/01_schema.sql). Si cambia el esquema, hay que actualizar este diagrama a mano.

Notación de las relaciones: `||` = exactamente uno (FK `NOT NULL`), `|o` = cero o uno (FK que admite `NULL`), `o{` = cero o muchos.

```mermaid
erDiagram
    usuario {
        uuid id PK
        citext email UK
        varchar nombre
        varchar hash_password
        text sueldo_declarado "cifrado (enc:v1)"
        timestamptz created_at
    }

    institucion {
        uuid id PK
        varchar nombre
        varchar tipo "banco | emisor_tarjeta | afp | fintech | otro"
        boolean participante_sfa
    }

    categoria {
        uuid id PK
        uuid padre_id FK "subcategoría"
        varchar nombre
        varchar tipo "gasto | ingreso"
    }

    conexion {
        uuid id PK
        uuid usuario_id FK
        uuid institucion_id FK
        varchar estado "activa | expirada | revocada | error"
        timestamptz ultima_sincronizacion
    }

    cuenta {
        uuid id PK
        uuid conexion_id FK
        uuid usuario_id FK
        varchar id_externo "único por conexión"
        varchar tipo
        varchar numero_enmascarado
        varchar apodo
        varchar moneda
        numeric saldo
        timestamptz actualizado_at
    }

    consentimiento {
        uuid id PK
        uuid conexion_id FK
        jsonb alcance_rar "RAR, campos cifrados"
        timestamptz fecha_inicio
        timestamptz fecha_expiracion
        varchar estado "vigente | expirado | revocado"
    }

    consentimiento_tratamiento {
        uuid id PK
        uuid usuario_id FK
        varchar finalidad "entrenamiento_modelos | asistente_ia"
        varchar estado "vigente | expirado | revocado"
        varchar version_texto
        timestamptz fecha_inicio
        timestamptz fecha_expiracion
        timestamptz revocado_at
    }

    suscripcion {
        uuid id PK
        uuid usuario_id FK
        varchar nombre "único por usuario"
        varchar periodicidad
        numeric monto_esperado
        date proxima_fecha_estimada
        varchar estado "detectada | confirmada | descartada"
    }

    meta {
        uuid id PK
        uuid usuario_id FK
        varchar nombre
        numeric monto_objetivo
        numeric monto_ahorrado
        date fecha_objetivo
        numeric probabilidad_estimada "0..1"
        smallint meses_estimados
        timestamptz proyectada_en
        timestamptz creada_en
    }

    transaccion {
        uuid id PK
        uuid cuenta_id FK
        uuid categoria_id FK "NULL = por revisar"
        uuid suscripcion_id FK
        varchar payload_crudo_ref "ObjectId en Mongo"
        varchar id_externo "único por cuenta"
        numeric monto "negativo = cargo"
        varchar moneda
        date fecha
        varchar glosa_original
        varchar glosa_normalizada
        varchar categoria_origen
        varchar estado "pendiente | confirmado | excluido"
        varchar hash_dedup UK
        numeric confianza_clasificacion "0..1"
        boolean es_recurrente
        varchar fuente "sfa | cartola | manual"
        timestamptz created_at
    }

    transaccion_origen {
        uuid id PK
        uuid transaccion_id FK
        varchar fuente "sfa | cartola | manual"
        varchar payload_crudo_ref
        varchar hash_dedup UK
        timestamptz recibido_at
    }

    correccion {
        uuid id PK
        uuid transaccion_id FK
        uuid usuario_id FK
        varchar tipo "recategorizar | marcar_duplicado | excluir | dividir"
        jsonb valor
        timestamptz created_at
    }

    bitacora_auditoria {
        uuid id PK
        uuid usuario_id FK "SET NULL al borrar usuario"
        varchar accion
        varchar recurso
        inet ip_origen
        timestamptz ocurrido_at
    }

    credito {
        uuid id PK
        uuid conexion_id FK
        uuid usuario_id FK
        varchar id_externo "único por conexión"
        varchar producto
        varchar tipo
        varchar moneda
        varchar estado
        numeric monto_original
        numeric cuota_mensual
        smallint plazo_meses
        smallint cuotas_restantes
        numeric saldo_actual
        numeric tasa_interes
        varchar tipo_tasa
        varchar proposito
        smallint dia_de_pago
        boolean en_mora
        varchar calendario_url
        timestamptz actualizado_at
    }

    incidente_seguridad {
        uuid id PK
        timestamptz ocurrido_at
        timestamptz detectado_at "inicia plazo de 72 h"
        varchar titulo
        text descripcion
        varchar datos_afectados
        text medidas
        varchar gravedad "baja | media | alta"
        varchar estado "detectado | notificado | cerrado"
        timestamptz notificado_at
        timestamptz autoridad_avisada_at
    }

    incidente_afectado {
        uuid incidente_id PK, FK
        uuid usuario_id PK, FK
        timestamptz avisado_at
        timestamptz visto_at
    }

    usuario             ||--o{ conexion                   : "autoriza"
    institucion         ||--o{ conexion                   : "provee"
    conexion            ||--o{ cuenta                     : "trae"
    usuario             ||--o{ cuenta                     : "posee"
    conexion            ||--o{ consentimiento             : "otorga"
    conexion            ||--o{ credito                    : "trae"
    usuario             ||--o{ credito                    : "posee"
    usuario             ||--o{ consentimiento_tratamiento : "consiente"
    usuario             ||--o{ suscripcion                : "tiene"
    usuario             ||--o{ meta                       : "define"
    categoria           |o--o{ categoria                  : "padre de"
    cuenta              ||--o{ transaccion                : "registra"
    categoria           |o--o{ transaccion                : "clasifica"
    suscripcion         |o--o{ transaccion                : "agrupa"
    transaccion         ||--o{ transaccion_origen         : "llegó también por"
    transaccion         ||--o{ correccion                 : "corregida por"
    usuario             ||--o{ correccion                 : "hace"
    usuario             |o--o{ bitacora_auditoria         : "queda en"
    incidente_seguridad ||--o{ incidente_afectado         : "afecta a"
    usuario             ||--o{ incidente_afectado         : "es avisado"
```
