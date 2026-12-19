'use client';
import React, { useState, useEffect } from 'react';
import { cn } from '../../utils/cn';
import { eyeHideIcon, eyeShowIcon } from '@/utils/SVG';
import DateTimeField, { isDateTimeField } from './DateTimeField';

const CustomInput = ({
  label,
  name,
  type = 'text',
  placeholder = '',
  value,
  onChange,
  onBlur,
  onKeyDown,
  required = false,
  readOnly = false,
  disabled = false,
  icon,
  parent_className = '',
  autocomplete = 'on',
  className = '',
  id = '',
  inputRef = null,
  err,
  onBtnClick,
  btnContent,
  info,
  autoFocus = false,
  min,
  max,
  maxLength,
  step,
  inputMode,
  inlineError = false,
  onInpute,
}) => {
  const [touched, setTouched] = useState(false);
  const [internalErr, setInternalErr] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  // setError(err);
  useEffect(() => {
    if (touched && required && !value) {
      setInternalErr(`${label || placeholder || name} is required`);
    }
    else {
      setInternalErr('');
    }
  }, [value, touched, required, label, name, placeholder]);

  const displayErr = (typeof err === 'string' && err.length) ? err : internalErr;
  const errorId = displayErr ? `${id || name}-error` : undefined;

  const handleBlur = (e) => {
    setTouched(true);
    if (onBlur) onBlur(e);
  };

  const handleChange = (e) => {
    if (onChange) onChange(e);
  };

  const effectiveType = (type === 'password' && showPassword) ? 'text' : type;
  const hasDateTime = isDateTimeField(effectiveType);
  const Input = hasDateTime ? DateTimeField : 'input';

  return (
    <div className={cn('relative mb-5 w-full', parent_className)}>
      {label && (
        <label
          htmlFor={name}
          className="block text-sm font-medium text-primary-text mb-1"
        >
          {label}
          {required && <span className="text-error ml-1">*</span>}
        </label>
      )}
      <div className="relative flex items-center gap-2">
        {icon && (
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-white-300">
            {icon}
          </div>
        )}
        <Input
          {...(hasDateTime && icon ? { displayClassName: 'left-10' } : {})}
          type={effectiveType}
          name={name}
          id={id ? id : name}
          ref={inputRef}
          placeholder={placeholder}
          value={value}
          onChange={handleChange}
          onBlur={handleBlur}
          onKeyDown={onKeyDown}
          required={required}
          maxLength={maxLength}
          readOnly={readOnly}
          disabled={disabled}
          autoComplete={autocomplete}
          aria-invalid={!!displayErr}
          aria-describedby={errorId}
          className={cn(`text-most-text  block w-full px-3 py-2 border sm:text-sm
          ${displayErr ? 'border-error' : 'border-white-200'} 
          rounded-lg shadow-xs placeholder-white-400 focus:outline-none
          focus:border-0.5 focus:ring-3
          ${(displayErr && readOnly)
              ? 'focus:ring-error focus:ring-3 focus:border-error focus:border-0.5 '
              : 'focus:ring-blue-500/30  focus:border-blue-500 focus:border-0.5'} 
          ${readOnly || disabled ? 'bg-black-200 pointer-events-none opacity-75' : ''}
               ${icon ? 'pl-10' : ''}
          ${type === 'password' ? 'pr-10' : ''}
          ${className} 
          `)}
          tabIndex={readOnly || disabled ? -1 : undefined}
          onFocus={readOnly ? (e) => e.target.blur() : undefined}
          autoFocus={autoFocus}
          min={min}
          max={max}
          step={step}
          inputMode={inputMode ?? (type === 'number' ? 'decimal' : undefined)}
          onInput={(e) => onInpute?.(e)}
        />

        {type === 'password' && !readOnly && (
          <button
            type="button"
            onClick={() => setShowPassword(v => !v)}
            className="absolute right-3 top-1/2 -translate-y-1/2 hover:text-white-600 focus:outline-none text-white-300"
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            tabIndex={-1}
          >
            {showPassword ? (
              // eye closed (slash) icon
              <>{eyeHideIcon()}</>
            ) : (
              // eye open icon
              <>{eyeShowIcon()}</>
            )}
          </button>
        )}

        {(onBtnClick || btnContent) && (
          <button
            type="button"
            onClick={onBtnClick}
            className="btn-secondary"
          >
            {btnContent}
          </button>
        )}
      </div>
      {/* {console.log(readOnly)} */}
      {displayErr && <p id={errorId} className={cn('mt-1 text-sm text-error', !inlineError && 'absolute')}>{displayErr}</p>}
      {readOnly && info && <p id={errorId} className="mt-1 text-sm text-white-500 absolute">{info}</p>}
    </div>
  );
};

export default CustomInput;
