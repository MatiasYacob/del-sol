// #==========# CONTRATOS SWAGGER; LOS SERVICIOS VALIDAN CADA CAMPO #==========#
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { PAYMENT_METHODS } from "../clients/clients.validation.js";
export class CommercialLineBody {
  @ApiProperty() productId!: number;
  @ApiProperty({ minimum: 1 }) quantity!: number;
  @ApiPropertyOptional({
    example: "10.00",
    description: "Porcentaje de 0 a 99,99; texto decimal",
  })
  discount?: string;
}
export class CollectionBody {
  @ApiProperty({ example: "1000.00", description: "Texto DECIMAL(22,2)" })
  amount!: string;
  @ApiProperty({ enum: PAYMENT_METHODS }) method!: string;
  @ApiPropertyOptional({ maxLength: 50 }) reference?: string;
}
export class RetailBody {
  @ApiPropertyOptional({ type: Number, nullable: true }) clientId?:
    | number
    | null;
  @ApiProperty() local!: number;
  @ApiProperty({ description: "Caja propia abierta en el local de la venta" })
  tillId!: number;
  @ApiProperty({ type: [CommercialLineBody], minItems: 1, maxItems: 50 })
  items!: CommercialLineBody[];
  @ApiProperty({
    type: [CollectionBody],
    minItems: 1,
    maxItems: 10,
    description:
      "La suma debe coincidir exactamente con el total calculado por el servidor",
  })
  payments!: CollectionBody[];
  @ApiPropertyOptional({ maxLength: 200 }) note?: string;
  @ApiProperty({ format: "uuid" }) requestId!: string;
}
export class OpenTillBody {
  @ApiProperty() local!: number;
  @ApiProperty({
    example: "0.00",
    description: "Fondo inicial no negativo; texto decimal",
  })
  fund!: string;
  @ApiPropertyOptional({ maxLength: 200 }) note?: string;
  @ApiProperty({ format: "uuid" }) requestId!: string;
}
export class RetailCorrectionBody {
  @ApiProperty({ minimum: 0, description: "Versión leída al abrir la venta" })
  version!: number;
  @ApiProperty({ description: "true: anular; false: corregir" })
  cancel!: boolean;
  @ApiProperty({ maxLength: 200 }) reason!: string;
  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description:
      "Caja propia abierta en el local original, necesaria si cambia un medio de cobro",
  })
  tillId?: number | null;
  @ApiPropertyOptional({ type: Number, nullable: true }) clientId?:
    | number
    | null;
  @ApiPropertyOptional({
    type: [CommercialLineBody],
    description: "Solo en correcciones; nunca enviar precios",
  })
  items?: CommercialLineBody[];
  @ApiPropertyOptional({
    type: [CollectionBody],
    description:
      "Distribución completa de cobros vigente, solo en correcciones",
  })
  payments?: CollectionBody[];
  @ApiPropertyOptional({ maxLength: 200 }) note?: string;
  @ApiProperty({ format: "uuid" }) requestId!: string;
  @ApiPropertyOptional({
    description: "Huella devuelta por preview, obligatoria para confirmar",
  })
  previewToken?: string;
}
export class CloseTillBody {
  @ApiProperty({
    example: "12000.50",
    description: "Efectivo físico contado, incluido el fondo inicial",
  })
  declared!: string;
  @ApiPropertyOptional({ maxLength: 200 }) note?: string;
  @ApiProperty({ format: "uuid" }) requestId!: string;
}
export class ReturnLineBody {
  @ApiProperty({ description: "ID del detalle, no ID del producto" })
  detailId!: number;
  @ApiProperty({ minimum: 1 }) quantity!: number;
  @ApiProperty({
    description: "Falso si la mercadería no vuelve al stock vendible",
  })
  restock!: boolean;
}
export class ReturnBody {
  @ApiProperty({ enum: ["wholesale", "retail"] }) kind!: "wholesale" | "retail";
  @ApiProperty() saleId!: number;
  @ApiProperty({ type: [ReturnLineBody], minItems: 1, maxItems: 50 })
  items!: ReturnLineBody[];
  @ApiProperty({ maxLength: 200 }) reason!: string;
  @ApiPropertyOptional({
    type: [CollectionBody],
    description:
      "La suma debe ser exactamente la parte de dinero a devolver; vacío si todo se aplica a deuda",
  })
  refunds?: CollectionBody[];
  @ApiPropertyOptional({
    description: "Caja propia del local original, obligatoria si hay reintegro",
  })
  tillId?: number;
  @ApiProperty({ format: "uuid" }) requestId!: string;
}
