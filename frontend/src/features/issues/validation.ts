import { z } from "zod";
import { byteLength, categories, fields, priorities } from "@/types/registry";

export const limitedText = (label: string, maximum: number, required = true) =>
  z.string().trim().refine((value) => !required || value.length > 0, label + " requis.")
    .refine((value) => byteLength(value) <= maximum, "Maximum de " + maximum + " octets UTF-8.");

export const issueFormSchema = z.object({
  issueType: z.string().regex(/^\d$/, "Choisissez une catégorie.").refine((value) => Number(value) < categories.length, "Catégorie invalide."),
  location: limitedText("Lieu", fields.location),
  description: limitedText("Description", fields.description),
  priority: z.string().regex(/^\d$/, "Choisissez une priorité.").refine((value) => Number(value) < priorities.length, "Priorité invalide."),
});
export type IssueFormValues = z.infer<typeof issueFormSchema>;
