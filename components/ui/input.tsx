import type { InputHTMLAttributes, Ref } from "react";

/**
 * Shared text input. Full width, 44px min height (touch), themed via
 * `field-dark` (surface + accent focus ring).
 */
export function Input({
  className = "",
  ref,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) {
  return <input ref={ref} className={`field-dark w-full ${className}`} {...rest} />;
}
