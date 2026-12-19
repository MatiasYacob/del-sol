// #==========# CONTRATOS OPENAPI; EL SERVICIO VALIDA EN EJECUCIÓN #==========#
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { PAYMENT_METHODS } from "./clients.validation.js";
export class ClientBody {
  @ApiProperty({ maxLength: 50 }) name!: string;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: "Texto numérico BIGINT positivo; sin validación fiscal",
  })
  cuit?: string | null;
  @ApiProperty({ maxLength: 50 }) address!: string;
  @ApiProperty({ maxLength: 50 }) phone!: string;
  @ApiProperty({ maxLength: 50, format: "email" }) email!: string;
  @ApiProperty() zoneId!: number;
}
export class ZoneBody {
  @ApiProperty({ maxLength: 50 }) description!: string;
}
export class SubzoneBody extends ZoneBody {
  @ApiProperty() zoneId!: number;
}
export class ClientStatusBody {
  @ApiProperty() active!: boolean;
}
export class OpeningBody {
  @ApiProperty({
    type: String,
    example: "12500.00",
    description: "Importe positivo, texto DECIMAL(22,2)",
  })
  amount!: string;
  @ApiProperty({ maxLength: 200 }) reason!: string;
  @ApiProperty({
    format: "uuid",
    description: "UUID v4; reutilizar solo para reintentar la misma operación",
  })
  requestId!: string;
}
export class PaymentBody {
  @ApiPropertyOptional({
    description:
      "Caja abierta propia; si se omite debe existir exactamente una",
  })
  tillId?: number;
  @ApiProperty({ type: String, example: "5000.00" }) amount!: string;
  @ApiProperty({ enum: PAYMENT_METHODS }) method!: string;
  @ApiPropertyOptional({
    maxLength: 50,
    description: "Referencia textual; no crea un remito",
  })
  reference?: string;
  @ApiPropertyOptional({ maxLength: 200 }) note?: string;
  @ApiProperty({ format: "uuid" }) requestId!: string;
}
