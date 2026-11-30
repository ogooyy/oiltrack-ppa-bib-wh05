import { z } from "zod";

export const passwordSchema = z.string()
  .min(10, "Minimal 10 karakter")
  .regex(/[a-z]/, "Harus ada huruf kecil").regex(/[A-Z]/, "Harus ada huruf besar").regex(/\d/, "Harus ada angka");
