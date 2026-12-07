import { customType } from "drizzle-orm/pg-core";

export const sha256Hex = customType<{ data: string }>({
  dataType: () => "sha256_hex",
});
