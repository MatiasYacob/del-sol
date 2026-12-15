// #==========# LOCALES SIN AGREGAR UNA ENTIDAD AL MODELO #==========#
import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { integer } from "./products.validation.js";

@Injectable()
export class ProductsConfig {
  readonly locals: number[];
  constructor(config: ConfigService) {
    const values = config
      .get<string>("STOCK_LOCALS", "1,2,3")
      .split(",")
      .map((value) => integer(value.trim(), "Local"));
    if (
      !values.length ||
      values.length > 20 ||
      new Set(values).size !== values.length
    )
      throw new Error(
        "STOCK_LOCALS requiere entre uno y veinte locales distintos.",
      );
    this.locals = values.sort((a, b) => a - b);
  }
}
