// #==========# CONTRATOS SWAGGER; VALIDACIÓN REAL EN EL SERVICIO #==========#
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
export class ProductBody {
  @ApiProperty({ maxLength: 20 }) code!: string;
  @ApiProperty({ maxLength: 100 }) name!: string;
  @ApiProperty({ type: Number }) brandId!: number;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: "12500.50",
    description:
      "DECIMAL(22,2), cadena decimal exacta; null si no está definido.",
  })
  retailPrice?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, example: "11000.00" })
  wholesalePrice?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, example: "8000.00" })
  purchasePrice?: string | null;
}
export class BrandBody {
  @ApiProperty({ maxLength: 50 }) description!: string;
}
export class ProductStatusBody {
  @ApiProperty() active!: boolean;
}
export class MinimumBody {
  @ApiProperty({ minimum: 0, maximum: 2147483647 }) minimum!: number;
}
export class MovementBody {
  @ApiProperty() productId!: number;
  @ApiProperty({
    description: "Local habilitado en STOCK_LOCALS; por defecto 1, 2 o 3",
  })
  local!: number;
  @ApiProperty({ enum: ["ingreso", "egreso"] }) type!: "ingreso" | "egreso";
  @ApiProperty({ minimum: 1, maximum: 2147483647 }) quantity!: number;
  @ApiProperty({ maxLength: 200 }) reason!: string;
  @ApiProperty({
    format: "uuid",
    description:
      "UUID v4 por operación. Reutilizarlo solo para reintentar la misma operación.",
  })
  requestId!: string;
}
