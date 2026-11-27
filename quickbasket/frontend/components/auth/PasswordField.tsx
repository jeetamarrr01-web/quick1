'use client';

import { useState } from 'react';

type PasswordFieldProps = {
  name: string;
  label: string;
  autoComplete: 'current-password' | 'new-password';
  required?: boolean;
};

export function PasswordField({ name, label, autoComplete, required = true }: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);

  return (
    <label className="auth-field">
      {label}
      <span className="password-input">
        <input
          name={name}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          minLength={name === 'password' && autoComplete === 'new-password' ? 10 : undefined}
          maxLength={72}
          pattern={name === 'password' && autoComplete === 'new-password' ? '(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9]).*' : undefined}
          required={required}
        />
        <button
          type="button"
          className="password-toggle"
          aria-label={visible ? 'Hide password' : 'Show password'}
          onClick={() => setVisible((current) => !current)}
        >
          {visible ? 'Hide' : 'Show'}
        </button>
      </span>
    </label>
  );
}
