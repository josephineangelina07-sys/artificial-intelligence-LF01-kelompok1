"use client";

import { useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";

interface AuthFieldProps {
  label: string;
  type?: "text" | "email" | "password";
  name: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  error?: string | null;
  helperText?: string;
  required?: boolean;
  disabled?: boolean;
  labelAction?: React.ReactNode;
}

export function AuthField({
  label,
  type = "text",
  name,
  value,
  onChange,
  placeholder,
  autoComplete,
  error,
  helperText,
  required = false,
  disabled = false,
  labelAction,
}: AuthFieldProps) {
  const inputId = useId();
  const errorId = useId();
  const helperId = useId();
  const [showPassword, setShowPassword] = useState(false);

  const isPassword = type === "password";
  const resolvedType = isPassword ? (showPassword ? "text" : "password") : type;

  const describedBy = [
    error ? errorId : null,
    helperText ? helperId : null,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={inputId}
          className="block text-sm font-semibold text-ink"
        >
          {label}
        </label>
        {labelAction ?? null}
      </div>

      <div className="relative">
        <input
          id={inputId}
          name={name}
          type={resolvedType}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          required={required}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          className={`h-12 w-full rounded-[16px] border bg-paper/75 px-4 text-[15px] text-ink placeholder:text-ink-soft transition-colors focus:bg-card focus:ring-2 focus:ring-accent/20 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 ${
            isPassword ? "pr-12" : ""
          } ${
            error
              ? "border-accent focus:border-accent"
              : "border-line-strong focus:border-accent"
          }`}
        />

        {isPassword ? (
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={
              showPassword ? "Sembunyikan kata sandi" : "Lihat kata sandi"
            }
            aria-pressed={showPassword}
            className="absolute inset-y-0 right-1 my-auto inline-flex h-10 w-10 items-center justify-center rounded-full text-ink-soft transition-colors hover:text-ink"
          >
            {showPassword ? (
              <EyeOff size={18} strokeWidth={1.7} aria-hidden="true" />
            ) : (
              <Eye size={18} strokeWidth={1.7} aria-hidden="true" />
            )}
          </button>
        ) : null}
      </div>

      {error ? (
        <p id={errorId} role="alert" className="text-sm leading-5 text-accent">
          {error}
        </p>
      ) : helperText ? (
        <p id={helperId} className="text-xs leading-5 text-ink-soft">
          {helperText}
        </p>
      ) : null}
    </div>
  );
}
