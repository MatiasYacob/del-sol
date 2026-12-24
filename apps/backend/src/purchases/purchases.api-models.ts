import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
class OrderLine {
  @ApiProperty() productId!: number;
  @ApiProperty() quantity!: number;
}
class ReceiptLine {
  @ApiProperty() detailId!: number;
  @ApiProperty() quantity!: number;
}
export class OrderBody {
  @ApiProperty() supplierId!: number;
  @ApiProperty() number!: number;
  @ApiProperty({ example: "2026-12-23" }) date!: string;
  @ApiProperty({ type: [OrderLine] }) items!: OrderLine[];
  @ApiProperty({ format: "uuid" }) requestId!: string;
  @ApiPropertyOptional({ description: "Obligatoria al editar" })
  version?: number;
}
export class ReceiptBody {
  @ApiProperty() local!: number;
  @ApiProperty() date!: string;
  @ApiProperty({ maxLength: 50 }) reference!: string;
  @ApiPropertyOptional() note?: string;
  @ApiPropertyOptional({ nullable: true }) invoiceId?: number | null;
  @ApiProperty({ type: [ReceiptLine] }) items!: ReceiptLine[];
  @ApiProperty({ format: "uuid" }) requestId!: string;
}
export class CancelOrderBody {
  @ApiProperty() reason!: string;
  @ApiProperty() version!: number;
  @ApiProperty({ format: "uuid" }) requestId!: string;
}
export class LinkInvoiceBody {
  @ApiProperty() invoiceId!: number;
  @ApiProperty({ format: "uuid" }) requestId!: string;
}
