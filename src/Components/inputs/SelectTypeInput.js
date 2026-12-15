'use client';
import React, {
  useState,
  useEffect,
  useCallback,
  memo,
  useRef,
  useMemo,
  useId,
} from 'react';
import { cn } from '../../utils/cn';
import { axiosInstance } from '@/lib/axiosInstance';
import Loading from '../Loading';
import { downArrow } from '@/utils/SVG';
import { useHighlight } from '@/hooks/useHighlight';

// -------------- helpers --------------
const normalizeOption = (item) => {
  if (item == null) return null;
  if (typeof item === 'string') return { label: item, value: item };
  if (typeof item === 'object') {
    if ('label' in item && 'value' in item) return { ...item, label: String(item.label), value: String(item.value) };
    if ('value' in item) return { label: String(item.value), value: String(item.value) };
    if ('name' in item && '_id' in item) return { label: String(item.name), value: String(item._id) };
    if ('name' in item && 'id' in item) return { label: String(item.name), value: String(item.id) };
    // fallback: first string field
    const first = Object.values(item).find(
      (v) => typeof v === 'string' && v.trim()
    );
    return { label: String(first ?? ''), value: String(first ?? '') };
  }
  return { label: String(item), value: String(item) };
};

const normalizeArray = (arr) => {
  if (!Array.isArray(arr)) return [];
  return arr.map(normalizeOption).filter(Boolean);
};

const toTitleCase = (s) => {
  if (typeof s !== 'string') return '';
  return s.trim().replace(/\s+/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
};

function htmlToPlain(label, saveinfo) {
  const originalLabel = label
  if (!label) return ''
  if (typeof label === 'object') return label;
  if (typeof label === 'string' && /<[^>]+>/.test(label)) {
    if (typeof window !== 'undefined' && typeof window.DOMParser === 'function') {
      const parser = document.createElement('div');
      parser.innerHTML = label;
      const firstEl = parser.firstElementChild;
      if (firstEl) {
        console.log("/<[^>]+>/", String(firstEl.textContent || '').trim())
        label = String(firstEl.textContent || '').trim();
        if (label.length > 0 && typeof originalLabel === 'string' && /<[^>]+>/.test(originalLabel) && saveinfo) {
          console.log("firstEl.outerHTML", firstEl.outerHTML)
          console.log("originalLabel", originalLabel.replace(firstEl.outerHTML,''))
          const labelstring = htmlToPlainForSearch(originalLabel.replace(firstEl.outerHTML, ''))
          if (saveinfo) saveinfo(labelstring)
        }
      }
    }
  }

  return String(label);
}

function htmlToPlainForSearch(label) {
  if (!label) return '';
  if (typeof label === 'object') return label;
  if (typeof label === 'string' && /<[^>]+>/.test(label)) {
    // Create a temporary DOM element (browser-safe)
    const temp = document.createElement('div');
    // temp.innerHTML = label;
    console.log("label", label, label.split(/<[^>]+>/).filter((item) => item.replace('\n    ','')))
    let finallabel = String(label.trim().split(/<[^>]+>/).map((item) => item.replace('\n    ','')).filter((item) => item).join(' - ')).trim();
    return finallabel;
  }
  return String(label);
}
// -------------- component --------------
const SelectTypeInput = ({
  id,
  type = 'text',
  label,
  name,
  placeholder = '',
  options: optionsProp,
  value, // ← SINGLE SOURCE OF TRUTH (parent)
  onChange,
  required = false,
  readOnly = false,
  disabled = false,
  parent_className = '',
  className = '',
  allowCustomValue = false,
  apiget,
  apiparams,
  params,
  apipost,
  onBlur,
  callBack,
  buttonName,
  inputRef = null,
  dropdownHeight = 'max-h-40',
  err,
  onFocus,
  autoFocus = false,
  inputLoading,
  icon,
  renderOption,
  onSearch,
  remoteSearch = false,
  searching = false,
  explicitSelection = false,
  emptyMessage,
  inlineDropdown = false,
  description,
}) => {
  // local UI only
  const [inputValue, setInputValue] = useState('');   // what user sees
  const [localOptions, setOptions] = useState(() => normalizeArray(optionsProp || []));
  const remoteOptions = useMemo(() => remoteSearch ? normalizeArray(optionsProp) : [], [remoteSearch, optionsProp]);
  const options = remoteSearch ? remoteOptions : localOptions;
  const [showOptions, setShowOptions] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(null);
  const editing = useRef(false);
  const syncedValue = useRef(null);
  const listId = useId();
  const [loading, setLoading] = useState(inputLoading || false);
  const [fetching, setFetching] = useState(false);
  const [created, setCreated] = useState(false);
  const [info, setInfo] = useState('');
  const [touched, setTouched] = useState(false);
  const [internalErr, setInternalErr] = useState('');
  const rootRef = useRef(null);
  const componentinput = useRef(null);
  inputRef = inputRef || componentinput;
  const dropdownRef = useRef(null);
  const clearBtnRef = useRef(null);
  const listItemRefs = useRef([]);
  const listRef = useHighlight(inputValue.toLowerCase(), 'inputHighlight');
  // Helper: find by option.value OR by plain-text option.label
  const findOptionByValueOrLabel = useCallback((opts, v) => {
    if (!v) return { found: null, matched: null };
    const sv = String(v);
    let found = opts.find((o) => String(o.value) === sv);
    if (found) return { found, matched: 'value' };
    found = opts.find((o) => htmlToPlain(o.label).toLowerCase() === sv.toLowerCase());
    if (found) return { found, matched: 'label' };
    return { found: null, matched: null };
  }, []);

  // Avoid infinite onChange loops by remembering last emitted pair
  const lastSyncRef = useRef({ value: null, label: null });

  // stable emitter so callbacks can depend on it safely
  const emitChange = useCallback((val, labelText) => {
    onChange?.({
      target: { name, value: val },
      label: { name, value: labelText },
    });
  }, [onChange, name]);
  const strictLabel = useCallback((opts, raw) => opts.find(option => option.value === raw)?.label || raw, []);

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
  const descriptionId = description && !(explicitSelection && showOptions && editing.current)
    ? `${listId}-description` : undefined;

  useEffect(() => {
    if (explicitSelection) inputRef.current?.setCustomValidity(required && !value ? `Select ${label || 'an option'}` : '');
  }, [explicitSelection, required, value, inputRef, label]);

  // ------------ 1) fetch options once (and when api deps change) ------------
  const fetchOptions = useCallback(
    async (searchValue = '', ignore = false) => {
      if (!apiget) {
        setOptions(normalizeArray(optionsProp || []));
        return;
      }
      setFetching(true);
      try {
        const queryParams = {};
        if (params?.productType) queryParams.productType = params.productType;
        if (params?.category) queryParams.category = params.category;
        if (searchValue) queryParams.search = searchValue;

        const base = (apiget || '').replace(/\/+$/, '');
        const suffix = (apiparams || '').replace(/^\/+/, '');
        const url = suffix ? `${base}/${suffix}` : base;

        const res = await axiosInstance.get(
          url,
          Object.keys(queryParams).length ? { params: queryParams } : undefined
        );

        if (!ignore && Array.isArray(res.data)) {
          setOptions(normalizeArray(res.data));
        }
      } catch (e) {
        if (!ignore) {
          setOptions([]);
          setInternalErr(
            e?.response?.data?.message || e.message || 'Failed to fetch'
          );
        }
      } finally {
        if (!ignore) setFetching(false);
      }
    },
    [apiget, apiparams, optionsProp, params?.productType, params?.category]
  );

  useEffect(() => {
    if (remoteSearch) return;
    let ignore = false;
    fetchOptions('', ignore);
    return () => {
      ignore = true;
    };
  }, [fetchOptions, remoteSearch]);

  // ------------ 2) parent -> inputValue sync (ONLY here) ------------
  useEffect(() => {
    const raw = value == null ? '' : String(value);
    if (explicitSelection) {
      if (syncedValue.current !== raw) editing.current = false;
      syncedValue.current = raw;
      if (!editing.current) setInputValue(strictLabel(options, raw));
      return;
    }
    if (!raw) {
      // empty value: clear input and reset guard
      setInputValue((prev) => (prev !== '' ? '' : prev));
      lastSyncRef.current = { value: '', label: '' };
      return;
    }

    // Try to find by value first, then by label (plain text)
    const { found } = findOptionByValueOrLabel(options, raw);
    // console.log("found", found)
    // Normalize to canonical (value,label)
    const normalizedValue = found ? String(found.value) : raw;
    const nextLabel = found ? htmlToPlain(found.label) : raw;

    // Keep what user sees in sync with normalized label
    setInputValue((prev) => (prev === nextLabel ? prev : nextLabel));

    // Emit onChange only if the normalized pair changed since last sync
    const last = lastSyncRef.current;
    if (last.value !== normalizedValue || last.label !== nextLabel) {
      lastSyncRef.current = { value: normalizedValue, label: nextLabel };
      emitChange?.(normalizedValue, nextLabel);
      // onChange?.({ target: { name, value: normalizedValue }, label: { name, value: nextLabel } });
    }
  }, [value, options, findOptionByValueOrLabel, onChange, name, emitChange, explicitSelection, strictLabel]);

  // ------------ 3) validation ------------
  useEffect(() => {
    if (touched && required && !(explicitSelection ? value : inputValue)) {
      setInternalErr(`${label || placeholder || name} is required`);
    } else {
      setInternalErr('');
    }
  }, [touched, required, inputValue, label, placeholder, name, explicitSelection, value]);

  // ------------ 4) derived filtered options ------------
  const filteredOptions = useMemo(() => {
    if (fetching) return [];
    if (remoteSearch) return searching ? [] : options.filter(option => !option.selectedOnly);
    if (explicitSelection && (!showOptions || !editing.current)) return options;
    if (!inputValue) return options;

    const needle = inputValue.toLowerCase().trim();

    // 1. Filter out the non-matches first (your existing logic, slightly cleaned up)
    const matchedOptions = options.filter((opt) => {
      const plainLabel = (opt.searchText ?? htmlToPlainForSearch(opt.label)).toLowerCase();
      return (
        needle.split(' ').every((w) => plainLabel.includes(w)) ||
        plainLabel.includes(needle)
      );
    });

    // 2. Sort the remaining matches by relevance
    return matchedOptions.sort((a, b) => {
      const plainA = htmlToPlainForSearch(a.label).toLowerCase();
      const plainB = htmlToPlainForSearch(b.label).toLowerCase();

      // Priority 1: Exact Match
      const aIsExact = plainA === needle;
      const bIsExact = plainB === needle;
      if (aIsExact && !bIsExact) return -1; // Push A to the top
      if (!aIsExact && bIsExact) return 1;  // Push B to the top

      // Priority 2: Starts With (e.g., searching "bl" puts "blanket" above "table")
      const aStartsWith = plainA.startsWith(needle);
      const bStartsWith = plainB.startsWith(needle);
      if (aStartsWith && !bStartsWith) return -1;
      if (!aStartsWith && bStartsWith) return 1;

      // Priority 3: Leave as is (both are just partial includes in the middle of the word)
      return 0;
    });
  }, [options, inputValue, fetching, remoteSearch, searching, explicitSelection, showOptions]);

  // ------------ helpers ------------

  const handleSelect = useCallback(
    (option) => {
      const labelText = renderOption || explicitSelection ? option.label : htmlToPlain(option.label, setInfo);
      editing.current = false;
      setInputValue(labelText);
      setShowOptions(false);
      setHighlightedIndex(null);
      setCreated(false);
      emitChange(option.value, labelText);
    },
    [emitChange, renderOption, explicitSelection]
  );

  const handleFocus = useCallback(() => {
    onFocus?.();
    if (readOnly || disabled) return;
    // Always open the dropdown on focus so the inline "Create" option can be shown
    setShowOptions(true);
    setHighlightedIndex(0);
    onSearch?.('');
  }, [onFocus, onSearch, readOnly, disabled]);

  const handleBlur = useCallback(
    (e) => {
      setTouched(true);
      const next = e?.relatedTarget;
      // if blur goes to dropdown, ignore
      // console.log('rootRef.current', rootRef.current, 'next', next, 'rootRef.current.contains(next)', rootRef.current.contains(next), 'clearBtnRef.current', clearBtnRef.current);
      if (rootRef.current && next && rootRef.current.contains(next) && !clearBtnRef.current) return;
      setShowOptions(false); // this is not working as expected after typeing or selecting focuse moves to next element which is this --> (<button type="button" aria-label="Clear selection" class="absolute right-3 top-1/2 -translate-y-1/2 text-md text-white-300 scale-90 hover:text-white-700 w-[20px] h-[20px] flex justify-center items-center">✕</button>)  it's right but option should be hidden

      if (!allowCustomValue) {
        const v = value == null ? '' : String(value);
        editing.current = false;
        if (explicitSelection) {
          setInputValue(strictLabel(options, v));
          onBlur?.(e);
          return;
        }
        // console.log('v', v);
        if (!v) {
          // console.log('clearing input', clearBtnRef);
          clearBtnRef.current = false // i want to make here non focus element
          setInputValue('');
        } else {
          const found = options.find((o) => String(o.value) === v);
          if (found) setInputValue(htmlToPlain(found.label));
          else setInputValue(v);
        }
      }

      onBlur?.(e);
    },
    [allowCustomValue, value, options, onBlur, strictLabel, explicitSelection]
  );

  const handleChange = useCallback(
    (e) => {
      const val = e.target.value;
      editing.current = true;
      setInputValue(val);
      setShowOptions(true);
      setHighlightedIndex(0);

      onSearch?.(val);
      if (explicitSelection) return;
      if (allowCustomValue) {
        emitChange(val, val);
      } else {
        // only emit if exact match
        const match = options.find(
          (opt) => htmlToPlain(opt.label) === val
        );
        if (match) {
          emitChange(match.value, htmlToPlain(match.label));
        }
      }
    },
    [allowCustomValue, options, emitChange, onSearch, explicitSelection]
  );

  // clear from parent / button

  const clearSelection = useCallback(() => {
    editing.current = false;
    setInputValue('');
    setShowOptions(false);
    setHighlightedIndex(null);
    setCreated(false);
    setInfo('');
    emitChange('', '');
    onSearch?.('');
    if (required) inputRef.current.focus();
  }, [emitChange, required, inputRef, onSearch]);


  // create & save
  const shouldShowCreateButton =
    (apipost || typeof callBack === 'function') &&
    inputValue.trim() &&
    !options.some(
      (o) => htmlToPlain(o.label).toLowerCase() === inputValue.trim().toLowerCase()
    );

  const handleCreateAndSave = useCallback(async () => {
    const val = inputValue.trim();
    if (!val) return;

    // custom callback
    if (typeof callBack === 'function') {
      try {
        await callBack({ name, label: val, value: val });
        // console.log('created');
        setCreated(true);
      } catch (e) {
        setInternalErr(e?.message || 'Callback failed');
      }
      return;
    }

    if (!apipost) return;
    setLoading(true);
    try {
      await axiosInstance.post(apipost, { [name]: val });
      await fetchOptions('');
      emitChange(val, val);
      setCreated(true);
    } catch (e) {
      setInternalErr(e?.response?.data?.message || e.message || 'Failed to create');
    } finally {
      setLoading(false);
    }
  }, [inputValue, name, callBack, apipost, fetchOptions, emitChange]);

  const handleKeyDown = useCallback((e) => {
    const extra = shouldShowCreateButton ? 1 : 0;
    const listCount = filteredOptions.length + extra;
    if (explicitSelection && showOptions && e.key === 'Enter') e.preventDefault();
    if (explicitSelection && e.key === 'Escape') {
      editing.current = false;
      setInputValue(strictLabel(options, String(value ?? '')));
      setShowOptions(false);
      return;
    }
    if (explicitSelection && !showOptions && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      handleFocus();
      return;
    }
    if (!showOptions || listCount === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => {
        if (prev === null || prev === listCount - 1) return 0;
        return prev + 1;
      });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => {
        if (prev === null || prev === 0) return listCount - 1;
        return prev - 1;
      });
    } else if (e.key === 'Enter') {
      if (highlightedIndex !== null) {
        e.preventDefault();

        // Check if the highlighted index matches the Create button at the BOTTOM
        if (shouldShowCreateButton && highlightedIndex === filteredOptions.length) {
          handleCreateAndSave();
        } else {
          // Regular options now map 1:1 with the highlightedIndex
          const opt = filteredOptions[highlightedIndex];
          if (opt) handleSelect(opt);
        }
      }
    } else if (e.key === 'Escape') {
      setShowOptions(false);
    } else if (e.key === 'Tab' && !explicitSelection) {
      if (showOptions) {
        if (highlightedIndex !== null) {
          // Check if it's the bottom Create button
          if (shouldShowCreateButton && highlightedIndex === filteredOptions.length) {
            handleCreateAndSave();
          } else {
            // Direct 1:1 mapping for regular options
            const opt = filteredOptions[highlightedIndex];
            if (opt) handleSelect(opt);
          }
        }
        setShowOptions(false);
      }
    }
  }, [filteredOptions, highlightedIndex, showOptions, handleSelect, handleCreateAndSave, shouldShowCreateButton,
    explicitSelection, options, strictLabel, value, handleFocus]);



  // scroll into view
  useEffect(() => {
    if (showOptions && dropdownRef.current) {
      const container = document.getElementById('main_display');
      if (!container) return;
      const timer = setTimeout(() => {
        const rect = dropdownRef.current.getBoundingClientRect();
        const cRect = container.getBoundingClientRect();
        if (rect.bottom > cRect.bottom) {
          container.scrollBy({
            top: rect.bottom - cRect.bottom + 10,
            behavior: 'smooth',
          });
        }
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [showOptions]);

  // when highlighted item changes via keyboard, ensure it's visible in the list
  useEffect(() => {
    if (!showOptions) return;
    if (highlightedIndex == null) return;
    const el = listItemRefs.current[highlightedIndex];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({
        block: 'nearest',
        inline: 'nearest',
        behavior: 'smooth',
      });
    }
  }, [highlightedIndex, showOptions]);

  // Reset refs array length to avoid leftovers when the filtered list shrinks
  useEffect(() => {
    listItemRefs.current = [];
  }, [filteredOptions, shouldShowCreateButton]);

  const hasDropdownContent = filteredOptions.length > 0 || shouldShowCreateButton || searching || Boolean(emptyMessage);

  return (
    <div ref={rootRef} className={cn(`mb-5 w-full relative ${parent_className}`)}>
      {/* {loading || fetching  ? <Loading variant='skeleton' className='h-9' /> : */}
      <>
        {label && (loading || fetching) ? <Loading variant='skeleton' className='h-3 mb-2 inline-block text-sm w-[50%] ' /> : label ? (
          <label
            htmlFor={name}
            className="block text-sm font-medium text-primary-text mb-1"
          >
            {label} {required && <span className="text-error ml-1">*</span>}
          </label>
        ) : null}


        {loading || fetching ? <Loading variant='skeleton' className='h-[38px] inline-block' /> : (<div className="relative flex items-center gap-2">
          {icon && (
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-white-300">
              {icon}
            </div>
          )}
          <input
            id={id || name}
            name={name}
            type={type}
            required={required}
            value={inputValue}
            placeholder={loading ? 'Saving...' : placeholder}
            onChange={handleChange}
            onFocus={handleFocus}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            readOnly={readOnly}
            ref={inputRef}
            autoComplete="off"
            disabled={loading || disabled}
            aria-invalid={!!displayErr}
            aria-describedby={[errorId, descriptionId].filter(Boolean).join(' ') || undefined}
            aria-label={!label ? placeholder : undefined}
            role={explicitSelection ? 'combobox' : undefined}
            aria-autocomplete={explicitSelection ? 'list' : undefined}
            aria-expanded={explicitSelection ? showOptions && hasDropdownContent : undefined}
            aria-controls={explicitSelection && showOptions && hasDropdownContent ? listId : undefined}
            aria-activedescendant={explicitSelection && showOptions && filteredOptions[highlightedIndex] ? `${listId}-${highlightedIndex}` : undefined}
            className={cn(
              `block flex-2 px-3 py-2 border sm:text-sm rounded-lg shadow-xs placeholder-white-400 focus:outline-none focus:border-0.5 focus:ring-3
                ${icon ? 'pl-10' : ''}`,
              displayErr
                ? 'border-error focus:ring-error/30 focus:border-error'
                : 'border-white-200 focus:ring-blue-500/30 focus:border-blue-500',
              readOnly || disabled ? 'bg-black-200 pointer-events-none opacity-75' : '',
              loading ? 'bg-gray-100 text-gray-400' : '',
              className
            )}
            autoFocus={autoFocus}
            tabIndex={readOnly || disabled ? -1 : 0}
          />

          {!loading && (
            inputValue && !shouldShowCreateButton && !readOnly && !disabled ? (
              <button
                type="button"
                aria-label="Clear selection"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-md text-white-300 scale-90 hover:text-white-700 w-[20px] h-[20px] flex justify-center items-center"
                onMouseDown={(e) => e.preventDefault()}
                onClick={clearSelection}
                ref={clearBtnRef}
                tabIndex={0}
              >
                ✕
              </button>
            ) : (
              !shouldShowCreateButton &&
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-2xl text-white-300 scale-75 pointer-events-none flex justify-center items-center">
                {downArrow()}
              </span>
            )
          )}
        </div>)}

        {descriptionId ? <div id={descriptionId} className="mt-1">{description}</div> : null}

        {showOptions && hasDropdownContent && (
          <div className={cn('z-90 rounded-lg w-full', inlineDropdown ? 'relative' : 'absolute')} ref={dropdownRef}>
            <div
              className={cn(
                'mb-5 mt-1 bg-black-200 border border-white-200 overflow-hidden shadow-lg rounded-lg backdrop-blur-2xl',
                dropdownHeight
              )}
            >
              <ul className={cn('overflow-y-auto w-full p-1.5', dropdownHeight)} ref={renderOption || explicitSelection ? undefined : listRef}
                id={explicitSelection ? listId : undefined} role={explicitSelection ? 'listbox' : undefined}>
                {searching && <li className="px-3 py-2 text-sm text-secondary-text" role="status">Searching…</li>}
                {!searching && !filteredOptions.length && !shouldShowCreateButton && emptyMessage && (
                  <li className="px-3 py-2 text-sm text-secondary-text" role="status">{emptyMessage}</li>
                )}
                {/* 1. Render the Filtered Options FIRST */}
                {filteredOptions.map((option, index) => (
                  <li
                    key={option.value}
                    id={explicitSelection ? `${listId}-${index}` : undefined}
                    role={explicitSelection ? 'option' : undefined}
                    aria-selected={explicitSelection ? option.value === String(value ?? '') : undefined}
                    // Options just use their normal index (0, 1, 2...)
                    ref={(el) => { listItemRefs.current[index] = el; }}
                    className={cn(
                      'px-3 py-3 cursor-pointer text-sm rounded-lg font-medium',
                      highlightedIndex === index ? 'bg-white-100' : ''
                    )}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      if (!explicitSelection) handleSelect(option);
                    }}
                    onClick={explicitSelection ? () => handleSelect(option) : undefined}
                  >
                    {renderOption ? renderOption(option) : explicitSelection
                      ? <span>{option.label}</span>
                      : <span dangerouslySetInnerHTML={{ __html: option.label }} />}
                    {/* <span>{htmlToPlainForSearch(option.label)}</span> */}
                  </li>
                ))}

                {/* 2. Render the Create Button at the BOTTOM */}
                {shouldShowCreateButton && (
                  <li
                    // The create button takes the last slot (e.g., if there are 3 options, this is index 3)
                    ref={(el) => { listItemRefs.current[filteredOptions.length] = el; }}
                    className={cn(
                      'px-3 py-3 cursor-pointer text-sm rounded-lg font-medium mt-1 no-highlight', // Added a slight border/margin to separate it visually
                      highlightedIndex === filteredOptions.length ? 'bg-white-100' : ''
                    )}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleCreateAndSave();
                    }}>
                    + Create &quot;{inputValue.trim()}&quot; {label ? `in ${label}` : ''}
                  </li>
                )}
              </ul>
            </div>
          </div>
        )}

        {displayErr && (
          <p id={errorId} className={cn('mt-1 text-sm text-error', !description && !inlineDropdown && 'absolute')}>
            {displayErr}
          </p>
        )}
        {!displayErr && info && (
          <p className="mt-1 text-xs text-primary-text absolute px-2 lowercase">
            {info}
          </p>
        )}
      </>
      {/* } */}
    </div>
  );
};

export default memo(SelectTypeInput);
