// #==========# CONTRATOS VISIBLES EN SWAGGER #==========#
// Las reglas de ejecución están en validation.ts; estos modelos describen la API.
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class EmployeeBody {
  @ApiProperty({ maxLength: 50 }) name!: string;
  @ApiProperty({ maxLength: 50 }) surname!: string;
  @ApiPropertyOptional({
    nullable: true,
    type: Number,
    minimum: 1,
    maximum: 2147483647,
  })
  document?: number | null;
  @ApiPropertyOptional({ nullable: true, type: String, maxLength: 50 }) phone?:
    | string
    | null;
}
export class EditUserBody {
  @ApiProperty({ maxLength: 50 }) username!: string;
  @ApiProperty({ minimum: 1, type: Number }) roleId!: number;
  @ApiProperty({ nullable: true, type: Number }) employeeId!: number | null;
}
export class CreateUserBody {
  @ApiProperty({ maxLength: 50 }) username!: string;
  @ApiProperty({ minimum: 1, type: Number }) roleId!: number;
  @ApiPropertyOptional({
    type: Number,
    description: "Empleado existente. Excluyente con employee.",
  })
  employeeId?: number;
  @ApiPropertyOptional({
    type: EmployeeBody,
    description: "Empleado nuevo creado en la misma transacción.",
  })
  employee?: EmployeeBody;
  @ApiProperty({ minLength: 12, maxLength: 256, format: "password" })
  password!: string;
  @ApiProperty({ format: "password" }) confirmation!: string;
}
export class StatusBody {
  @ApiProperty() active!: boolean;
}
export class PasswordBody {
  @ApiProperty({ minLength: 12, maxLength: 256, format: "password" })
  password!: string;
  @ApiProperty({ format: "password" }) confirmation!: string;
}
