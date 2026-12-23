// #==========# CONTRATO SWAGGER DEL MÓDULO APROBADO #==========#
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
export class SupplierBody {
  @ApiProperty({ maxLength: 50 }) name!: string;
  @ApiPropertyOptional({
    nullable: true,
    description: "Texto numérico dentro de BIGINT",
  })
  cuit?: string | null;
  @ApiProperty({ maxLength: 50 }) address!: string;
  @ApiPropertyOptional({ maxLength: 50, nullable: true }) phone?: string | null;
  @ApiPropertyOptional({ maxLength: 50, nullable: true }) email?: string | null;
  @ApiPropertyOptional({ maxLength: 50, nullable: true }) contact?:
    | string
    | null;
}
export class SupplierStatusBody {
  @ApiProperty() active!: boolean;
}
export class SupplierInvoiceBody {
  @ApiProperty({ maxLength: 13 }) number!: string;
  @ApiProperty({
    example: "1000.50",
    description: "DECIMAL(22,2) positivo, como texto",
  })
  amount!: string;
  @ApiProperty({ format: "date" }) date!: string;
  @ApiProperty({ format: "date" }) dueDate!: string;
  @ApiProperty({ format: "uuid" }) requestId!: string;
}
export class SupplierPaymentBody {
  @ApiProperty({ minimum: 1, maximum: 2147483647 }) receipt!: number;
  @ApiProperty({ example: "100.00" }) amount!: string;
  @ApiProperty({ format: "date" }) date!: string;
  @ApiProperty({
    enum: ["efectivo", "transferencia", "tarjeta", "cheque", "otro"],
  })
  method!: string;
  @ApiProperty({ format: "uuid" }) requestId!: string;
}
export class SupplierCreditBody {
  @ApiProperty({ maxLength: 13 }) number!: string;
  @ApiProperty({ example: "100.00" }) amount!: string;
  @ApiProperty({ format: "date" }) date!: string;
  @ApiPropertyOptional({
    nullable: true,
    description: "Factura del mismo proveedor; se aplica primero a ella",
  })
  invoiceId?: number | null;
  @ApiProperty({ maxLength: 250 }) reason!: string;
  @ApiProperty({ format: "uuid" }) requestId!: string;
}
