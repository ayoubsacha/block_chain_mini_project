import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/utils/cn";

const variants = cva("btn", {
  variants: { variant: { default: "btn-primary", outline: "btn-outline", ghost: "btn-ghost", danger: "btn-danger" }, size: { default: "", sm: "btn-sm", icon: "btn-icon" } },
  defaultVariants: { variant: "default", size: "default" },
});

export function Button({ asChild, variant, size, className, type = "button", ...props }: ComponentProps<"button"> & VariantProps<typeof variants> & { asChild?: boolean }) {
  const Component = asChild ? Slot : "button";
  return <Component {...(!asChild && { type })} className={cn(variants({ variant, size }), className)} {...props} />;
}
