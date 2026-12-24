import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
class QuoteLine {
  @ApiProperty() productId!: number;
  @ApiProperty() quantity!: number;
  @ApiProperty({ example: "5.00" }) discount!: string;
}
export class QuoteBody {
  @ApiProperty({ enum: ["retail", "wholesale"] }) kind!: string;
  @ApiPropertyOptional({ nullable: true }) clientId?: number | null;
  @ApiPropertyOptional({ description: "Obligatorio sin cliente registrado" })
  recipientName?: string;
  @ApiPropertyOptional() address?: string;
  @ApiPropertyOptional({ nullable: true }) cuit?: string | null;
  @ApiProperty() local!: number;
  @ApiProperty() date!: string;
  @ApiPropertyOptional({ nullable: true }) validUntil?: string | null;
  @ApiPropertyOptional() note?: string;
  @ApiProperty({ type: [QuoteLine] }) items!: QuoteLine[];
  @ApiProperty({ format: "uuid" }) requestId!: string;
  @ApiPropertyOptional({ description: "Obligatoria al editar" })
  version?: number;
}
export class QuoteCancelBody {
  @ApiProperty() reason!: string;
  @ApiProperty() version!: number;
  @ApiProperty({ format: "uuid" }) requestId!: string;
}
